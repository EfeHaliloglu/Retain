import { eq, sql } from 'drizzle-orm';

import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';

import { ftsQuery, queryTerms, refreshIndex, search, snippet } from './index';

const T0 = new Date(2026, 11, 10, 9, 0);
let db: AnyDb;

async function seed() {
  await db.insert(schema.courses).values([
    { id: 'c1', title: 'Fizik 1', defaultLang: 'tr', glossary: [], archived: false, createdAt: T0, updatedAt: T0 },
  ]);
  const session = (id: string, courseId: string | null, title: string) => ({
    id,
    courseId,
    title,
    mode: 'lecture',
    sourceLang: 'tr',
    cardLangMode: 'same',
    status: 'ready' as const,
    recordedAt: T0,
    createdAt: T0,
    updatedAt: T0,
  });
  await db.insert(schema.sessions).values([session('s1', 'c1', 'Ölçme'), session('s2', null, 'Optik')]);
  await db.insert(schema.summaries).values({
    sessionId: 's2',
    title: 'Optik',
    tldr: 'IŞIK kırılması ve mercekler.',
    chapters: [],
    keyPoints: [],
    formulas: [],
    meeting: null,
    promptVersion: 'consolidate.v1',
  });
  await db.insert(schema.transcriptSegs).values([
    { sessionId: 's1', idx: 0, startMs: 0, endMs: 8000, text: 'Bugün ölçme ve birimlerle başlıyoruz.' },
    { sessionId: 's1', idx: 1, startMs: 22_000, endMs: 30_000, text: 'Bir kilogram, platin iridyum silindirin kütlesiydi.' },
  ]);
  await db.insert(schema.concepts).values({
    id: 'k-c1',
    sessionId: 's1',
    term: 'İvme',
    definition: 'Hızın zamana göre değişimi',
    example: null,
    importance: 3,
    sourceIds: [],
  });
  const card = (id: string, sessionId: string, front: string, status = 'active') => ({
    id,
    sessionId,
    type: 'basic',
    front,
    back: 'cevap',
    bloom: 'remember',
    origin: 'ai',
    sourceIds: [],
    status,
    version: 1,
    updatedAt: T0,
  });
  await db
    .insert(schema.cards)
    .values([
      card('k1', 's1', 'Kütlenin SI birimi nedir?'),
      card('k2', 's1', 'Silinmiş kilogram kartı', 'deleted'),
      card('k3', 's2', 'Işık hızı nedir?'),
    ]);
}

beforeEach(async () => {
  db = createTestDb().db as unknown as AnyDb;
  await seed();
});

test('sorgu: katlanmış önekler, FTS işaretleri atılır', () => {
  expect(queryTerms('IŞIK "kırıl* -NEAR')).toEqual(['ışık', 'kırıl', 'near']);
  expect(ftsQuery(['ışık', 'a"b'])).toBe('"ışık"* "a""b"*');
  expect(ftsQuery([])).toBeNull();
});

test('döküm, kart, tanım ve özet bulunur; silinmiş kart yok', async () => {
  expect(await refreshIndex(db)).toBe(2);
  const kilo = await search(db, 'kilo');
  expect(kilo).toEqual([
    {
      kind: 'seg',
      ref: '1',
      sessionId: 's1',
      atMs: 22_000,
      snippet: 'Bir kilogram, platin iridyum silindirin kütlesiydi.',
    },
  ]);
  expect((await search(db, 'kütle birim')).map((h) => h.ref)).toEqual(['k1']);
  expect((await search(db, 'ivme')).map((h) => [h.kind, h.ref])).toEqual([['concept', 'k-c1']]);
});

test('Türkçe i kuralları: IŞIK = ışık = Işık; I ile i ayrı', async () => {
  await refreshIndex(db);
  const hits = await search(db, 'ışık');
  expect(hits.map((h) => [h.kind, h.ref]).sort()).toEqual([
    ['card', 'k3'],
    ['session', 's2'],
  ]);
  expect((await search(db, 'İVME')).map((h) => h.ref)).toEqual(['k-c1']);
  expect(await search(db, 'isik')).toEqual([]);
});

test('ders süzgeci', async () => {
  await refreshIndex(db);
  expect((await search(db, 'ışık', { courseId: 'c1' })).length).toBe(0);
  expect((await search(db, 'ışık', { courseId: null })).length).toBe(2);
});

test('değişmeyen oturum yeniden yazılmaz; kart düzenlenince ve silinince güncellenir', async () => {
  await refreshIndex(db);
  expect(await refreshIndex(db)).toBe(0);
  await db
    .update(schema.cards)
    .set({ front: 'Kütlenin birimi kilogramdır', version: 2, updatedAt: new Date(T0.getTime() + 1) })
    .where(eq(schema.cards.id, 'k1'));
  expect(await refreshIndex(db)).toBe(1);
  expect((await search(db, 'kilogramdır')).map((h) => h.ref)).toEqual(['k1']);
  await db.delete(schema.sessions).where(eq(schema.sessions.id, 's1'));
  expect(await refreshIndex(db)).toBe(0);
  const [[n]] = await db.values<[number]>(sql`select count(*) from search_fts where session_id = 's1'`);
  expect(Number(n)).toBe(0);
});

test('parça: eşleşmenin çevresi, asıl yazım', () => {
  const long = `${'a '.repeat(80)}Işık burada kırılır ${'b '.repeat(80)}`;
  const s = snippet(long, ['ışık'], 40);
  expect(s.startsWith('…')).toBe(true);
  expect(s.endsWith('…')).toBe(true);
  expect(s).toContain('Işık burada');
  expect(snippet('kısa metin', ['yok'])).toBe('kısa metin');
});
