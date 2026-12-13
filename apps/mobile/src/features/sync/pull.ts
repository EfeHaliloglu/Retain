/**
 * Senkron çekme (README §6.5, Faz 4.5): imleçten sonraki bütün sayfalar alınır, birlikte
 * uygulanır (`apply.ts`). Hazır olup dökümü telefonda olmayan oturumların dökümü paketten çekilir.
 * Aynı anda tek senkron çalışır; çağrı sürerken gelen istek aynı sözü alır.
 *
 * Tetikleyiciler: uygulama ön plana gelince, işleme bitince ve arşivde aşağı çekip yenileyince.
 * Çekmeden önce telefondaki kart düzenlemeleri (`outbox`) gönderilir; böylece dönen sayfalar
 * düzenlenmiş kartı zaten sunucudaki son haliyle getirir.
 */
import { and, inArray, isNull, ne, or } from 'drizzle-orm';

import { unwrap, type Api } from '@/api/client';
import { packageSchema, syncSchema, type SyncPage } from '@/api/schemas';
import * as schema from '@/db/schema';
import { pushOutbox } from '@/features/cards/edit';
import { createLogger } from '@/lib/logger';

import { applyPackage, applySync, getCursor, type AnyDb } from './apply';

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
  await fetchPackages(api, db);
  const changed = pages.reduce(
    (n, p) => n + p.sessions.length + p.cards.length + p.summaries.length + p.concepts.length + p.deleted.length,
    0,
  );
  log.info(`senkron: ${pages.length} sayfa, ${changed} değişiklik`);
  return changed;
}

/** İşlenmiş ama paketi (döküm, tahta notları) alınmamış ya da sonradan değişmiş oturumlar. */
async function fetchPackages(api: Api, db: AnyDb): Promise<void> {
  const missing = await db
    .select({ id: schema.sessions.id, seq: schema.sessions.changeSeq })
    .from(schema.sessions)
    .where(
      and(
        inArray(schema.sessions.status, ['ready', 'partial']),
        or(isNull(schema.sessions.packageSeq), ne(schema.sessions.packageSeq, schema.sessions.changeSeq)),
      ),
    );
  for (const { id, seq } of missing) {
    try {
      const pkg = packageSchema.parse(
        await unwrap(
          api.GET('/v1/sessions/{session_id}', {
            params: { path: { session_id: id } },
          }),
        ),
      );
      await applyPackage(db, id, pkg, seq);
    } catch (e) {
      // Paket sonraki senkronda yeniden denenir; özet ve kartlar zaten yazıldı.
      log.warn(`oturum paketi alınamadı: ${id}`, e);
    }
  }
}

let running: Promise<number> | null = null;

/** Tek seferde bir senkron; sürerken çağrılırsa aynı sonucu bekler. */
export function syncNow(api: Api, db: AnyDb): Promise<number> {
  running ??= pushOutbox(api, db)
    .catch((e: unknown) => log.warn('kart değişiklikleri gönderilemedi', e))
    .then(() => pullAll(api, db))
    .finally(() => {
    running = null;
  });
  return running;
}
