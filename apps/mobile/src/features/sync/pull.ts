/**
 * Senkron çekme (README §6.5, Faz 4.5): imleçten sonraki bütün sayfalar alınır, birlikte
 * uygulanır (`apply.ts`). Hazır olup dökümü telefonda olmayan oturumların dökümü paketten çekilir.
 * Aynı anda tek senkron çalışır; çağrı sürerken gelen istek aynı sözü alır.
 *
 * Tetikleyiciler: uygulama ön plana gelince, işleme bitince ve arşivde aşağı çekip yenileyince.
 */
import { and, eq, inArray, notExists } from 'drizzle-orm';

import { unwrap, type Api } from '@/api/client';
import { syncSchema, transcriptSchema, type SyncPage } from '@/api/schemas';
import * as schema from '@/db/schema';
import { createLogger } from '@/lib/logger';

import { applySync, applyTranscript, getCursor, type AnyDb } from './apply';

const log = createLogger('sync');
const PAGE_LIMIT = 500;
/** Sonsuz döngüye karşı: bir senkronda en çok bu kadar sayfa. */
const MAX_PAGES = 200;

export async function pullAll(api: Api, db: AnyDb): Promise<number> {
  let cursor = await getCursor(db);
  const pages: SyncPage[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await unwrap(api.GET('/v1/sync', { params: { query: { cursor, limit: PAGE_LIMIT } } }), syncSchema);
    pages.push(page);
    if (!page.has_more || page.cursor <= cursor) break;
    cursor = page.cursor;
  }
  await applySync(db, pages);
  await fetchMissingTranscripts(api, db);
  const changed = pages.reduce(
    (n, p) => n + p.sessions.length + p.cards.length + p.summaries.length + p.concepts.length + p.deleted.length,
    0,
  );
  log.info(`senkron: ${pages.length} sayfa, ${changed} değişiklik`);
  return changed;
}

async function fetchMissingTranscripts(api: Api, db: AnyDb): Promise<void> {
  const missing = await db
    .select({ id: schema.sessions.id })
    .from(schema.sessions)
    .where(
      and(
        inArray(schema.sessions.status, ['ready', 'partial']),
        notExists(
          db
            .select({ one: schema.transcriptSegs.idx })
            .from(schema.transcriptSegs)
            .where(eq(schema.transcriptSegs.sessionId, schema.sessions.id)),
        ),
      ),
    );
  for (const { id } of missing) {
    try {
      const pkg = transcriptSchema.parse(
        await unwrap(
          api.GET('/v1/sessions/{session_id}', {
            params: { path: { session_id: id } },
          }),
        ),
      );
      await applyTranscript(db, id, pkg.transcript);
    } catch (e) {
      // Döküm sonraki senkronda yeniden denenir; özet ve kartlar zaten yazıldı.
      log.warn(`döküm alınamadı: ${id}`, e);
    }
  }
}

let running: Promise<number> | null = null;

/** Tek seferde bir senkron; sürerken çağrılırsa aynı sonucu bekler. */
export function syncNow(api: Api, db: AnyDb): Promise<number> {
  running ??= pullAll(api, db).finally(() => {
    running = null;
  });
  return running;
}
