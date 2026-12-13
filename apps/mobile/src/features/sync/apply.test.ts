import { eq } from 'drizzle-orm';

import type { SyncPage } from '@/api/schemas';
import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';

import { applyPackage, applySync, getCursor, mergePages, type AnyDb } from './apply';

const T = '2026-12-13T09:00:00Z';
const empty: SyncPage = {
  cursor: 0,
  has_more: false,
  courses: [],
  sessions: [],
  notes: [],
  summaries: [],
  concepts: [],
  cards: [],
  quiz_items: [],
  deleted: [],
};
const course = {
  id: 'c1',
  title: 'Fizik 1',
  glyph: null,
  default_lang: 'tr',
  glossary: ['tork'],
  archived: false,
  created_at: T,
  updated_at: T,
  change_seq: 1,
};
const session = (seq: number, status: 'transcribing' | 'ready' = 'ready') => ({
  id: 's1',
  course_id: 'c1',
  mode: 'lecture',
  title: 'Ders 1',
  status,
  live: false,
  source_lang: 'tr',
  card_lang_mode: 'same',
  study_outputs: true,
  recorded_at: T,
  duration_ms: 3_240_000,
  expected_segments: null,
  error: null,
  stats: {},
  created_at: T,
  updated_at: T,
  change_seq: seq,
});
const card = (id: string, seq: number, front = 'Tork nedir?', status = 'active') => ({
  id,
  session_id: 's1',
  concept_id: null,
  type: 'basic',
  front,
  back: 'Kuvvet × kol',
  extra: null,
  bloom: 'remember',
  source_ids: ['seg-1'],
  covers_bookmark: null,
  status,
  origin: 'ai',
  version: 1,
  updated_at: T,
  change_seq: seq,
});

let db: AnyDb;
beforeEach(() => {
  db = createTestDb().db as unknown as AnyDb;
});

test('kart oturumundan önceki sayfada gelse de yazılır (yabancı anahtar)', async () => {
  // Kartlar 2-3, oturum durumu sonra güncellendiği için 5: ilk sayfada oturum yok.
  const p1: SyncPage = {
    ...empty,
    cursor: 3,
    has_more: true,
    courses: [course],
    cards: [card('k1', 2), card('k2', 3)],
  };
  const p2: SyncPage = { ...empty, cursor: 5, sessions: [session(5)] };
  await applySync(db, [p1, p2]);
  expect(await db.select().from(schema.cards)).toHaveLength(2);
  expect((await db.select().from(schema.sessions))[0]).toMatchObject({
    status: 'ready',
    title: 'Ders 1',
  });
  expect(await getCursor(db)).toBe(5);
});

test('tekrar uygulamak aynı sonucu verir; aynı satırın en yenisi kalır', async () => {
  const page: SyncPage = {
    ...empty,
    cursor: 5,
    courses: [course],
    sessions: [session(4, 'transcribing'), session(5)],
  };
  await applySync(db, [page]);
  await applySync(db, [page]);
  const rows = await db.select().from(schema.sessions);
  expect(rows).toHaveLength(1);
  expect(rows[0].status).toBe('ready');
  expect(rows[0].recordedAt).toEqual(new Date(T));
  expect(mergePages([page]).sessions).toHaveLength(1);
});

test('yerel düzenlemesi bekleyen kart ezilmez', async () => {
  await applySync(db, [
    {
      ...empty,
      cursor: 3,
      courses: [course],
      sessions: [session(2)],
      cards: [card('k1', 3)],
    },
  ]);
  await db
    .update(schema.cards)
    .set({ front: 'Elle düzelttim', localEditPending: true })
    .where(eq(schema.cards.id, 'k1'));
  await applySync(db, [{ ...empty, cursor: 9, cards: [card('k1', 9, 'Sunucu hali')] }]);
  expect((await db.select().from(schema.cards))[0].front).toBe('Elle düzelttim');
});

test('silinen kart yerelde silinir, tekrar durumu çöp kutusuna gider', async () => {
  await applySync(db, [
    {
      ...empty,
      cursor: 4,
      courses: [course],
      sessions: [session(2)],
      cards: [card('k1', 3), card('k2', 4)],
    },
  ]);
  const now = new Date('2026-12-14T00:00:00Z');
  await db.insert(schema.cardState).values(
    ['k1', 'k2'].map((cardId) => ({
      cardId,
      due: now,
      stability: 1,
      difficulty: 5,
      scheduledDays: 1,
      learningSteps: 0,
      reps: 1,
      lapses: 0,
      state: 2,
    })),
  );
  await applySync(
    db,
    [
      {
        ...empty,
        cursor: 7,
        cards: [card('k2', 6, 'x', 'deleted')],
        deleted: [{ entity: 'cards', id: 'k1', change_seq: 7 }],
      },
    ],
    now,
  );
  expect(await db.select().from(schema.cards)).toHaveLength(0);
  const states = await db.select().from(schema.cardState);
  expect(states.map((s) => s.deletedAt)).toEqual([now, now]);
});

test('silinen oturum çocuklarıyla birlikte gider', async () => {
  await applySync(db, [
    {
      ...empty,
      cursor: 3,
      courses: [course],
      sessions: [session(2)],
      cards: [card('k1', 3)],
    },
  ]);
  await applySync(db, [
    {
      ...empty,
      cursor: 8,
      deleted: [{ entity: 'sessions', id: 's1', change_seq: 8 }],
    },
  ]);
  expect(await db.select().from(schema.sessions)).toHaveLength(0);
  expect(await db.select().from(schema.cards)).toHaveLength(0);
  expect(await getCursor(db)).toBe(8);
});

test('oturum paketi döküm ve tahta notlarını yeniden yazar', async () => {
  await applySync(db, [{ ...empty, cursor: 2, courses: [course], sessions: [session(2)] }]);
  const seg = (idx: number) => ({
    idx,
    start_ms: idx * 1000,
    end_ms: idx * 1000 + 900,
    text: `cümle ${idx}`,
    avg_logprob: null,
  });
  const board = { id: 'b1', board_image_id: 'img1', content_md: '$F=ma$', latex: ['F=ma'], uncertain: false };
  await applyPackage(
    db,
    's1',
    { transcript: [seg(0), seg(1), seg(2)], board_notes: [board], images: [{ id: 'img1', at_ms: 1500, sha256: 'x' }] },
    2,
  );
  await applyPackage(
    db,
    's1',
    { transcript: [seg(0), seg(1)], board_notes: [board], images: [{ id: 'img1', at_ms: 1500, sha256: 'x' }] },
    3,
  );
  expect(await db.select().from(schema.transcriptSegs)).toHaveLength(2);
  const notes = await db.select().from(schema.boardNotes);
  expect(notes).toHaveLength(1);
  expect(notes[0].atMs).toBe(1500);
  expect((await db.select().from(schema.sessions))[0].packageSeq).toBe(3);
});

test('telefonda bekleyen not düzenlemesi senkronla ezilmez', async () => {
  await applySync(db, [{ ...empty, cursor: 2, courses: [course], sessions: [session(2)] }]);
  const note = (text: string, seq: number) => ({
    id: 'n1',
    session_id: 's1',
    at_ms: 1000,
    text,
    updated_at: T,
    change_seq: seq,
  });
  await applySync(db, [{ ...empty, cursor: 3, notes: [note('sunucu', 3)] }]);
  await db
    .update(schema.notes)
    .set({ text: 'telefonda düzeltildi', uploadState: 'pending' })
    .where(eq(schema.notes.id, 'n1'));
  await applySync(db, [{ ...empty, cursor: 4, notes: [note('sunucu eski', 4)] }]);
  expect((await db.select().from(schema.notes))[0].text).toBe('telefonda düzeltildi');
});
