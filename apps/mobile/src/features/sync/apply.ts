/**
 * Senkron uygulama (README §6.5, Faz 4.5): `GET /v1/sync` sayfalarını yerel tablolara yazar.
 *
 * Sayfalar `change_seq` sırasıyla gelir, tablo sırasıyla değil: oturum kartlarından sonra
 * güncellendiği için bir kart, oturumundan önceki sayfada gelebilir. Yabancı anahtarlar
 * bozulmasın diye bütün sayfalar toplanır (`mergePages`) ve ebeveynden çocuğa tablo sırasıyla
 * yazılır. Her yazma `upsert`'tür; yarıda kalan bir uygulama aynı sayfalarla tekrarlanabilir.
 * İmleç en son, her şey yazıldıktan sonra ilerletilir.
 *
 * Yerel düzenlemesi `outbox`'ta bekleyen kartın (`local_edit_pending`) sunucu hali yazılmaz.
 * Sunucuda silinen kartın tekrar durumu 30 gün çöp kutusunda kalır (`card_state.deleted_at`).
 */
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { BaseSQLiteDatabase, SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { SessionPackage, SyncPage } from '@/api/schemas';
import { atomic } from '@/db/atomic';
import * as schema from '@/db/schema';

export type AnyDb = BaseSQLiteDatabase<'sync' | 'async', any, typeof schema>;

export const CURSOR_KEY = 'sync_cursor';
const CHUNK = 100;

const date = (iso: string) => new Date(iso);
const dateOrNull = (iso: string | null) => (iso === null ? null : new Date(iso));

/** Birden çok sayfayı tek sayfada toplar; aynı satır birden çok gelirse en yenisi kalır. */
export function mergePages(pages: readonly SyncPage[]): SyncPage {
  const latest = <T extends { change_seq: number }>(rows: T[], key: (r: T) => string): T[] => {
    const m = new Map<string, T>();
    for (const r of rows) {
      const k = key(r);
      const prev = m.get(k);
      if (!prev || prev.change_seq <= r.change_seq) m.set(k, r);
    }
    return [...m.values()];
  };
  const all = <K extends keyof SyncPage>(k: K) => pages.flatMap((p) => p[k] as unknown[]) as SyncPage[K];
  return {
    cursor: pages.reduce((c, p) => Math.max(c, p.cursor), 0),
    has_more: pages.at(-1)?.has_more ?? false,
    courses: latest(all('courses'), (r) => r.id),
    sessions: latest(all('sessions'), (r) => r.id),
    notes: latest(all('notes'), (r) => r.id),
    summaries: latest(all('summaries'), (r) => r.session_id),
    concepts: latest(all('concepts'), (r) => r.id),
    cards: latest(all('cards'), (r) => r.id),
    quiz_items: latest(all('quiz_items'), (r) => r.id),
    deleted: latest(all('deleted'), (r) => `${r.entity}:${r.id}`),
  };
}

/** `INSERT … ON CONFLICT (pk) DO UPDATE SET` her sütun için `excluded` değeriyle. */
async function upsert<T extends SQLiteTable>(
  db: AnyDb,
  table: T,
  target: SQLiteColumn | SQLiteColumn[],
  rows: T['$inferInsert'][],
  where?: SQL,
): Promise<void> {
  if (rows.length === 0) return;
  const cols = Object.entries(table as unknown as Record<string, unknown>).filter(
    (e): e is [string, SQLiteColumn] => typeof e[1] === 'object' && e[1] !== null && 'columnType' in e[1],
  );
  const set: Record<string, SQL> = {};
  for (const [key, col] of cols) {
    if (key in rows[0]) set[key] = sql.raw(`excluded.${JSON.stringify(col.name)}`);
  }
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db
      .insert(table)
      .values(rows.slice(i, i + CHUNK))
      .onConflictDoUpdate({ target, set, setWhere: where });
  }
}

type CardIn = SyncPage['cards'][number];

/** Kartları yazar; yerelde düzenlenmeyi bekleyen kartın üstüne yazmaz. Yanlışlardan üretilen
 * kartlar (S4) senkronu beklemeden buradan girer; aynı satır sonra senkronla yeniden gelir. */
export async function upsertCards(db: AnyDb, cards: readonly CardIn[]): Promise<void> {
  await upsert(
    db,
    schema.cards,
    schema.cards.id,
    cards.map((c) => ({
      id: c.id,
      sessionId: c.session_id,
      conceptId: c.concept_id,
      type: c.type,
      front: c.front,
      back: c.back,
      extra: c.extra,
      bloom: c.bloom,
      origin: c.origin,
      coversBookmark: c.covers_bookmark,
      sourceIds: c.source_ids,
      status: c.status,
      version: c.version,
      updatedAt: date(c.updated_at),
      changeSeq: c.change_seq,
    })),
    eq(schema.cards.localEditPending, false),
  );
}

/** Sayfaları yerel veritabanına yazar ve imleci ilerletir. `now`: çöp kutusu zamanı. */
export async function applySync(db: AnyDb, pages: readonly SyncPage[], now = new Date()): Promise<void> {
  if (pages.length === 0) return;
  // Hepsi ya da hiçbiri: yarıda kalırsa imleç ilerlemez, sonraki senkron aynı sayfaları yeniden yazar.
  await atomic(db, (tx) => write(tx, mergePages(pages), now));
}

async function write(db: AnyDb, p: SyncPage, now: Date): Promise<void> {
  await upsert(
    db,
    schema.courses,
    schema.courses.id,
    p.courses.map((c) => ({
      id: c.id,
      title: c.title,
      defaultLang: c.default_lang,
      glossary: c.glossary,
      glyph: c.glyph,
      archived: c.archived,
      createdAt: date(c.created_at),
      updatedAt: date(c.updated_at),
      changeSeq: c.change_seq,
    })),
  );
  await upsert(
    db,
    schema.sessions,
    schema.sessions.id,
    p.sessions.map((s) => ({
      id: s.id,
      courseId: s.course_id,
      title: s.title,
      mode: s.mode,
      sourceLang: s.source_lang,
      cardLangMode: s.card_lang_mode,
      studyOutputs: s.study_outputs,
      status: s.status,
      live: s.live,
      recordedAt: dateOrNull(s.recorded_at),
      durationMs: s.duration_ms,
      expectedSegments: s.expected_segments,
      error: s.error,
      stats: s.stats,
      createdAt: date(s.created_at),
      updatedAt: date(s.updated_at),
      changeSeq: s.change_seq,
    })),
  );
  await upsert(
    db,
    schema.summaries,
    schema.summaries.sessionId,
    p.summaries.map((s) => ({
      sessionId: s.session_id,
      title: s.title,
      tldr: s.tldr,
      chapters: s.chapters,
      keyPoints: s.key_points,
      formulas: s.formulas,
      meeting: s.meeting,
      promptVersion: s.prompt_version,
      changeSeq: s.change_seq,
    })),
  );
  await upsert(
    db,
    schema.concepts,
    schema.concepts.id,
    p.concepts.map((c) => ({
      id: c.id,
      sessionId: c.session_id,
      term: c.term,
      definition: c.definition,
      example: c.example,
      importance: c.importance,
      sourceIds: c.source_ids,
      changeSeq: c.change_seq,
    })),
  );
  // Sunucuda silinmiş durumdaki kart yerelde de olmamalı; yerel düzenlemesi bekleyen kart ezilmez.
  const liveCards = p.cards.filter((c) => c.status !== 'deleted');
  await upsertCards(db, liveCards);
  await upsert(
    db,
    schema.quizItems,
    schema.quizItems.id,
    p.quiz_items
      .filter((q) => q.status !== 'deleted')
      .map((q) => ({
        id: q.id,
        sessionId: q.session_id,
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correct_index,
        answerText: q.answer_text,
        explanation: q.explanation,
        sourceIds: q.source_ids,
        status: q.status,
        changeSeq: q.change_seq,
      })),
  );
  await upsert(
    db,
    schema.notes,
    schema.notes.id,
    p.notes.map((n) => ({
      id: n.id,
      sessionId: n.session_id,
      atMs: n.at_ms,
      text: n.text,
      uploadState: 'uploaded' as const,
      updatedAt: date(n.updated_at),
      changeSeq: n.change_seq,
    })),
    // Telefonda düzenlenip henüz gönderilmemiş not, sunucunun eski haliyle ezilmez.
    eq(schema.notes.uploadState, 'uploaded'),
  );

  const removed = (entity: string) => p.deleted.filter((d) => d.entity === entity).map((d) => d.id);
  const deadCards = [...removed('cards'), ...p.cards.filter((c) => c.status === 'deleted').map((c) => c.id)];
  const deadQuiz = [...removed('quiz_items'), ...p.quiz_items.filter((q) => q.status === 'deleted').map((q) => q.id)];
  if (deadCards.length) {
    await db.delete(schema.cards).where(inArray(schema.cards.id, deadCards));
    await db
      .update(schema.cardState)
      .set({ deletedAt: now })
      .where(and(inArray(schema.cardState.cardId, deadCards), sql`${schema.cardState.deletedAt} is null`));
  }
  if (deadQuiz.length) await db.delete(schema.quizItems).where(inArray(schema.quizItems.id, deadQuiz));
  for (const [entity, table, col] of [
    ['concepts', schema.concepts, schema.concepts.id],
    ['notes', schema.notes, schema.notes.id],
    ['summaries', schema.summaries, schema.summaries.sessionId],
    ['sessions', schema.sessions, schema.sessions.id],
    ['courses', schema.courses, schema.courses.id],
  ] as const) {
    const ids = removed(entity);
    if (ids.length) await db.delete(table).where(inArray(col, ids));
  }

  await setCursor(db, p.cursor);
}

export async function getCursor(db: AnyDb): Promise<number> {
  const rows = await db.select().from(schema.syncMeta).where(eq(schema.syncMeta.key, CURSOR_KEY));
  return rows.length ? Number(rows[0].value) || 0 : 0;
}

async function setCursor(db: AnyDb, cursor: number): Promise<void> {
  await db
    .insert(schema.syncMeta)
    .values({ key: CURSOR_KEY, value: String(cursor) })
    .onConflictDoUpdate({
      target: schema.syncMeta.key,
      set: { value: String(cursor) },
    });
}

/** Oturum paketinden gelen dökümü yazar (oturum başına bir kez; eskisinin yerine). */
/** Oturum paketi (döküm ve tahta notları): senkron akışında olmayan, oturuma özel veriler. */
export async function applyPackage(db: AnyDb, sessionId: string, pkg: SessionPackage, seq: number): Promise<void> {
  await atomic(db, async (tx) => {
    await tx.delete(schema.transcriptSegs).where(eq(schema.transcriptSegs.sessionId, sessionId));
    const rows = pkg.transcript.map((s) => ({
      sessionId,
      idx: s.idx,
      startMs: s.start_ms,
      endMs: s.end_ms,
      text: s.text,
      avgLogprob: s.avg_logprob,
    }));
    for (let i = 0; i < rows.length; i += CHUNK) {
      await tx.insert(schema.transcriptSegs).values(rows.slice(i, i + CHUNK));
    }
    const at = new Map(pkg.images.map((img) => [img.id, img.at_ms]));
    await tx.delete(schema.boardNotes).where(eq(schema.boardNotes.sessionId, sessionId));
    if (pkg.board_notes.length) {
      await tx.insert(schema.boardNotes).values(
        pkg.board_notes.map((b) => ({
          id: b.id,
          sessionId,
          boardImageId: b.board_image_id,
          contentMd: b.content_md,
          latex: b.latex,
          uncertain: b.uncertain,
          atMs: at.get(b.board_image_id) ?? null,
        })),
      );
    }
    await tx.update(schema.sessions).set({ packageSeq: seq }).where(eq(schema.sessions.id, sessionId));
  });
}
