import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';
import { loadQuiz, recordAttempt } from '@/features/quiz/store';

import { State } from './fsrs';
import { courseStats, loadCourseMemoryMap, loadDeck, previewCard, recordReview, studyCounts } from './store';

const T0 = new Date(2026, 11, 10, 9, 0);
const now = new Date(2026, 11, 14, 20, 0);
let db: AnyDb;

async function seed() {
  await db.insert(schema.courses).values({
    id: 'c1',
    title: 'Fizik 1',
    defaultLang: 'tr',
    glossary: [],
    archived: false,
    createdAt: T0,
    updatedAt: T0,
  });
  for (const [id, courseId, at] of [
    ['s1', 'c1', T0],
    ['s2', null, new Date(2026, 11, 12, 9)],
  ] as const) {
    await db.insert(schema.sessions).values({
      id,
      courseId,
      title: id,
      mode: 'lecture',
      sourceLang: 'tr',
      cardLangMode: 'same',
      status: 'ready',
      recordedAt: at,
      createdAt: at,
      updatedAt: at,
    });
  }
  const card = (id: string, sessionId: string, extra: Partial<typeof schema.cards.$inferInsert> = {}) => ({
    id,
    sessionId,
    type: 'basic',
    front: `ön ${id}`,
    back: `arka ${id}`,
    bloom: 'remember',
    origin: 'ai',
    sourceIds: [],
    status: 'active',
    version: 1,
    updatedAt: T0,
    ...extra,
  });
  await db
    .insert(schema.cards)
    .values([
      card('k2', 's2'),
      card('k1', 's1'),
      card('k3', 's1', { status: 'draft' }),
      card('k4', 's2', { origin: 'mistake' }),
    ]);
}

beforeEach(async () => {
  db = createTestDb().db as unknown as AnyDb;
  await seed();
});

test('deste: eski oturumun kartı önce, yanlış kartı en başta; taslak yok', async () => {
  const { entries, cards } = await loadDeck(db, now, { newLimit: 20 });
  expect(entries.map((e) => e.cardId)).toEqual(['k4', 'k1', 'k2']);
  expect(cards.get('k1')!.courseTitle).toBe('Fizik 1');
  expect(cards.get('k1')!.at).toEqual(T0);
  const course = await loadDeck(db, now, { newLimit: 20, scope: { kind: 'course', id: 'c1' } });
  expect(course.entries.map((e) => e.cardId)).toEqual(['k1']);
});

test('derecelendirme kaydedilir, yeni kart sınırı sayılır, durum yeniden okunur', async () => {
  const p = await previewCard(db, 'k1', now, 0.9);
  expect(p[3].getTime() - now.getTime()).toBe(10 * 60_000);
  const r = await recordReview(db, 'k1', 3, now, 0.9);
  expect(r.state).toBe(State.Learning);
  const later = new Date(now.getTime() + 11 * 60_000);
  const r2 = await recordReview(db, 'k1', 3, later, 0.9);
  expect(r2.state).toBe(State.Review);
  const logs = await db.select().from(schema.reviewLogs);
  expect(logs.map((l) => l.state)).toEqual([State.New, State.Learning]);
  // k1 bugün görüldü: sınır 2 ise tek yer kaldı, onu önce gelen yanlış kartı (k4) alır
  const { entries } = await loadDeck(db, later, { newLimit: 2 });
  expect(entries.map((e) => e.cardId)).toEqual(['k4']);
  expect((await loadDeck(db, later, { newLimit: 3 })).entries.map((e) => e.cardId)).toEqual(['k4', 'k2']);
  const counts = await studyCounts(db, later, 2);
  expect(counts.today).toBe(1);
  expect(counts.tomorrow).toBe(1); // k2 yarın yeni kart olarak
});

test('mini test: oturum soruları ve karma test; cevap kaydı', async () => {
  const item = (id: string, sessionId: string) => ({
    id,
    sessionId,
    type: 'mcq',
    prompt: id,
    options: ['a', 'b'],
    correctIndex: 0,
    explanation: '',
    sourceIds: [],
    status: 'active',
  });
  await db.insert(schema.quizItems).values([item('q1', 's1'), item('q2', 's1'), item('q3', 's2')]);
  const qs = await loadQuiz(db, { kind: 'session', id: 's1' });
  expect(qs.map((q) => q.id)).toEqual(['q1', 'q2']);
  const mixed = await loadQuiz(db, { kind: 'course', id: 'c1' }, () => 0);
  expect(mixed.map((q) => q.id).sort()).toEqual(['q1', 'q2']);
  await recordAttempt(db, qs[0], { itemId: 'q1', chosen: '1', correct: false }, now);
  const rows = await db.select().from(schema.quizAttempts);
  expect(rows).toHaveLength(1);
  expect(rows[0].correct).toBe(false);
});

test('ders özeti', async () => {
  const empty = await courseStats(db, 'c1', now, 20, 0.9);
  expect(empty).toEqual({ sessions: 1, cards: 1, due: 1, learned: 0, recall: null });
  await recordReview(db, 'k1', 4, now, 0.9); // Kolay: doğrudan tekrar durumu
  const s = await courseStats(db, 'c1', new Date(now.getTime() + 86_400_000), 20, 0.9);
  expect(s.learned).toBe(1);
  expect(s.due).toBe(0);
  expect(s.recall).toBeGreaterThan(0.9);
});

test('hafıza haritası ve seçili kartlarla kısa tekrar', async () => {
  const before = await loadCourseMemoryMap(db, 'c1', now, 0.9);
  expect(before).toHaveLength(1);
  expect(before[0].id).toBe('k1');
  expect(before[0].retrievability).toBeNull();

  await recordReview(db, 'k1', 4, now, 0.9);
  const later = new Date(now.getTime() + 86_400_000);
  const after = await loadCourseMemoryMap(db, 'c1', later, 0.9);
  expect(after[0].retrievability).toBeGreaterThan(0.9);

  // Vadesi gelmemiş olsa bile seçili kart kapsamı o kartı hemen desteye alır.
  const targeted = await loadDeck(db, later, { newLimit: 0, scope: { kind: 'cards', ids: ['k1'] } });
  expect(targeted.entries.map((e) => e.cardId)).toEqual(['k1']);
});
