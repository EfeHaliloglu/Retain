/**
 * Çalışma verisi (Faz 6.1–6.2): desteyi kurar, derecelendirmeyi kaydeder. Tekrar durumu yalnızca
 * telefonda (`card_state`, `review_logs`); senkron bu tablolara dokunmaz.
 */
import { and, asc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import { atomic } from '@/db/atomic';
import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';
import { uuid7 } from '@/lib/uuid7';

import {
  getScheduler,
  newCard,
  previewDue,
  retrievability,
  review,
  reviveCard,
  State,
  toJson,
  type FsrsCard,
  type Grade,
} from './fsrs';
import { buildQueue, studyDay, type Entry } from './queue';
import type { MemoryCard } from './memory-map';

export type StudyCard = {
  id: string;
  sessionId: string;
  type: string;
  front: string;
  back: string;
  extra: string | null;
  origin: string;
  sourceIds: string[];
  sessionTitle: string | null;
  courseTitle: string | null;
  /** Kartın saat göğü: oturumun kayıt zamanı. */
  at: Date;
};

/** Deste kapsamı: bütün dersler, bir ders, bir oturum ya da seçili kartlar (Hafıza haritası). */
export type Scope =
  | { kind: 'all' }
  | { kind: 'course'; id: string }
  | { kind: 'session'; id: string }
  | { kind: 'cards'; ids: readonly string[] };

const STUDYABLE = ['active', 'needs_review'];

async function loadCards(db: AnyDb, scope: Scope) {
  if (scope.kind === 'cards' && scope.ids.length === 0) return [];
  const at = sql<number>`coalesce(${schema.sessions.recordedAt}, ${schema.sessions.createdAt})`;
  const where = [inArray(schema.cards.status, STUDYABLE)];
  if (scope.kind === 'course') where.push(eq(schema.sessions.courseId, scope.id));
  if (scope.kind === 'session') where.push(eq(schema.cards.sessionId, scope.id));
  if (scope.kind === 'cards') where.push(inArray(schema.cards.id, [...scope.ids]));
  return db
    .select({
      id: schema.cards.id,
      sessionId: schema.cards.sessionId,
      type: schema.cards.type,
      front: schema.cards.front,
      back: schema.cards.back,
      extra: schema.cards.extra,
      origin: schema.cards.origin,
      sourceIds: schema.cards.sourceIds,
      status: schema.cards.status,
      sessionTitle: schema.sessions.title,
      courseTitle: schema.courses.title,
      at,
    })
    .from(schema.cards)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.cards.sessionId))
    .leftJoin(schema.courses, eq(schema.courses.id, schema.sessions.courseId))
    .where(and(...where))
    .orderBy(asc(at), asc(schema.cards.id));
}

/** Bugün ilk kez görülen kart sayısı (günlük yeni kart sınırı için). */
async function newSeenToday(db: AnyDb, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(distinct ${schema.reviewLogs.cardId})` })
    .from(schema.reviewLogs)
    .where(and(eq(schema.reviewLogs.state, State.New), gte(schema.reviewLogs.reviewedAt, studyDay(now).start)));
  return Number(row?.n ?? 0);
}

export async function loadDeck(
  db: AnyDb,
  now: Date,
  opts: { newLimit: number; scope?: Scope },
): Promise<{ entries: Entry[]; cards: Map<string, StudyCard> }> {
  const scope = opts.scope ?? { kind: 'all' };
  const rows = await loadCards(db, scope);
  const cards = new Map<string, StudyCard>(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        sessionId: r.sessionId,
        type: r.type,
        front: r.front,
        back: r.back,
        extra: r.extra,
        origin: r.origin,
        sourceIds: r.sourceIds,
        sessionTitle: r.sessionTitle,
        courseTitle: r.courseTitle,
        at: new Date(Number(r.at)),
      },
    ]),
  );
  if (scope.kind === 'cards') {
    // Hafıza haritası kısa tekrarı: seçili kartlar vadeden bağımsız, verilen zayıflık sırasıyla gelir.
    const entries: Entry[] = scope.ids
      .filter((id) => cards.has(id))
      .map((cardId) => ({ cardId, kind: 'review' as const, due: now }));
    return { entries, cards };
  }
  const states = await db
    .select({
      cardId: schema.cardState.cardId,
      due: schema.cardState.due,
      state: schema.cardState.state,
      deletedAt: schema.cardState.deletedAt,
    })
    .from(schema.cardState);
  const entries = buildQueue({
    cards: rows.map((r, order) => ({ id: r.id, status: r.status, origin: r.origin, order })),
    states,
    now,
    newLimit: opts.newLimit,
    newSeenToday: await newSeenToday(db, now),
  });
  return { entries, cards };
}

async function currentCard(db: AnyDb, cardId: string, now: Date, retention: number): Promise<FsrsCard> {
  const [row] = await db
    .select({ fsrs: schema.cardState.fsrs })
    .from(schema.cardState)
    .where(and(eq(schema.cardState.cardId, cardId), isNull(schema.cardState.deletedAt)));
  return row ? reviveCard(row.fsrs) : newCard(getScheduler(retention), cardId, now);
}

/** Dört düğmenin altındaki aralıklar için sonraki vadeler. */
export async function previewCard(db: AnyDb, cardId: string, now: Date, retention: number) {
  return previewDue(getScheduler(retention), await currentCard(db, cardId, now, retention), now);
}

/** Derecelendirmeyi kaydeder: kartın yeni durumu ve geçmiş satırı tek işlemde. */
export async function recordReview(
  db: AnyDb,
  cardId: string,
  grade: Grade,
  now: Date,
  retention: number,
): Promise<{ due: Date; state: number }> {
  const s = getScheduler(retention);
  const before = await currentCard(db, cardId, now, retention);
  const { card } = review(s, before, grade, now);
  const due = card.dueAt as unknown as Date;
  const values = {
    due,
    state: card.state,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: now,
    fsrs: toJson(card),
    deletedAt: null,
  };
  await atomic(db, async (tx) => {
    await tx
      .insert(schema.cardState)
      .values({ cardId, ...values })
      .onConflictDoUpdate({ target: schema.cardState.cardId, set: values });
    await tx.insert(schema.reviewLogs).values({
      id: uuid7(),
      cardId,
      rating: grade,
      state: before.state,
      reviewedAt: now,
      fsrs: toJson(before),
    });
  });
  return { due, state: card.state };
}

/** Bugün kalan ve yarın gelecek kart sayıları (Çalış başlığı ve bitiş ekranı). */
export async function studyCounts(db: AnyDb, now: Date, newLimit: number, scope: Scope = { kind: 'all' }) {
  const { entries } = await loadDeck(db, now, { newLimit, scope });
  const today = entries.length;
  const { end } = studyDay(now);
  const tomorrowEnd = new Date(end);
  tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);
  const ids = new Set((await loadCards(db, scope)).map((c) => c.id));
  const states = await db.select().from(schema.cardState).where(isNull(schema.cardState.deletedAt));
  let reviewsTomorrow = 0;
  const seen = new Set<string>();
  for (const st of states) {
    if (!ids.has(st.cardId)) continue;
    if (st.state !== State.New) seen.add(st.cardId);
    if (st.state !== State.New && st.due >= end && st.due < tomorrowEnd) reviewsTomorrow++;
  }
  const unseen = [...ids].filter((id) => !seen.has(id)).length;
  const newToday = entries.filter((e) => e.kind === 'new').length;
  return { today, tomorrow: reviewsTomorrow + Math.min(newLimit, Math.max(0, unseen - newToday)) };
}

/**
 * Ders sayfası özeti (Faz 6.6): oturum ve kart sayısı, bugün gelecek kart, öğrenilen kart
 * (tekrar durumundaki), çalışılmış kartların bugünkü ortalama hatırlanma olasılığı.
 */
export async function courseStats(db: AnyDb, courseId: string, now: Date, newLimit: number, retention: number) {
  const [sessions] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.sessions)
    .where(eq(schema.sessions.courseId, courseId));
  const cards = await loadCards(db, { kind: 'course', id: courseId });
  const ids = new Set(cards.map((c) => c.id));
  const states = (await db.select().from(schema.cardState).where(isNull(schema.cardState.deletedAt))).filter((s) =>
    ids.has(s.cardId),
  );
  const s = getScheduler(retention);
  const recalls = states
    .map((st) => retrievability(s, reviveCard(st.fsrs), now))
    .filter((r): r is number => r !== null);
  const { today } = await studyCounts(db, now, newLimit, { kind: 'course', id: courseId });
  return {
    sessions: Number(sessions?.n ?? 0),
    cards: cards.length,
    due: today,
    learned: states.filter((st) => st.state === State.Review).length,
    recall: recalls.length ? recalls.reduce((a, b) => a + b, 0) / recalls.length : null,
  };
}

/** Hafıza haritası (Faz 7.12): dersin aktif kartları ve bugünkü FSRS hatırlanma olasılıkları. */
export async function loadCourseMemoryMap(
  db: AnyDb,
  courseId: string,
  now: Date,
  retention: number,
): Promise<MemoryCard[]> {
  const rows = await loadCards(db, { kind: 'course', id: courseId });
  if (!rows.length) return [];
  const ids = new Set(rows.map((r) => r.id));
  const states = await db.select().from(schema.cardState).where(isNull(schema.cardState.deletedAt));
  const byCard = new Map(states.filter((st) => ids.has(st.cardId)).map((st) => [st.cardId, st]));
  const s = getScheduler(retention);
  return rows.map((r) => {
    const st = byCard.get(r.id);
    const rec = st && st.state !== State.New ? retrievability(s, reviveCard(st.fsrs), now) : null;
    return {
      id: r.id,
      sessionId: r.sessionId,
      sessionAt: Number(r.at),
      retrievability: rec,
    };
  });
}

/** Hatırlatma planı için: çalışılmış kartların vadeleri, hiç görülmemiş kart ve bugün kalan yeni kart hakkı. */
export async function dueOutlook(db: AnyDb, now: Date, newLimit: number) {
  const ids = new Set((await loadCards(db, { kind: 'all' })).map((c) => c.id));
  const states = await db.select().from(schema.cardState).where(isNull(schema.cardState.deletedAt));
  const seen = new Set<string>();
  const dues: Date[] = [];
  for (const st of states) {
    if (!ids.has(st.cardId) || st.state === State.New) continue;
    seen.add(st.cardId);
    dues.push(st.due);
  }
  return {
    dues,
    unseenNew: [...ids].filter((id) => !seen.has(id)).length,
    newLeftToday: Math.max(0, newLimit - (await newSeenToday(db, now))),
  };
}
