import { eq } from 'drizzle-orm';

import { createApi } from '@/api/client';
import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';

import { conflictFor, deleteCard, editCard, pushOutbox, resolveConflict } from './edit';

const T = new Date('2026-12-14T09:00:00Z');

async function seed(db: AnyDb) {
  await db.insert(schema.sessions).values({
    id: 's1',
    mode: 'lecture',
    status: 'ready',
    sourceLang: 'tr',
    cardLangMode: 'same',
    createdAt: T,
    updatedAt: T,
  });
  await db.insert(schema.cards).values({
    id: 'k1',
    sessionId: 's1',
    type: 'basic',
    front: 'Tork nedir?',
    back: 'Kuvvet × kol',
    extra: null,
    bloom: 'remember',
    origin: 'ai',
    sourceIds: ['s000'],
    status: 'needs_review',
    version: 1,
    updatedAt: T,
  });
}

const server = (over: Record<string, unknown> = {}) => ({
  id: 'k1',
  session_id: 's1',
  concept_id: null,
  type: 'basic',
  front: 'Tork nedir?',
  back: 'Kuvvet × kol',
  extra: null,
  bloom: 'remember',
  source_ids: ['s000'],
  covers_bookmark: null,
  status: 'active',
  origin: 'ai',
  version: 2,
  updated_at: '2026-12-14T10:00:00Z',
  change_seq: 50,
  ...over,
});

type Route = (method: string, path: string, body: unknown) => [number, unknown];

function fakeApi(route: Route) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetch = jest.fn(async (input: RequestInfo | URL) => {
    const req = input as Request;
    const path = new URL(req.url).pathname;
    const text = await req.text();
    const body = text ? JSON.parse(text) : null;
    calls.push({ method: req.method, path, body });
    const [status, res] = route(req.method, path, body);
    if (status === 204) return new Response(null, { status });
    return new Response(JSON.stringify(res), {
      status,
      headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
    });
  });
  return { api: createApi({ baseUrl: 'http://srv', token: 'tok_0123456789abcdefghijklmn' }, { fetch }), calls };
}

async function card(db: AnyDb) {
  const [row] = await db.select().from(schema.cards).where(eq(schema.cards.id, 'k1'));
  return row;
}

test('düzenlemeler birleşir, ilk sürümle gider; sunucu yanıtı yazılır', async () => {
  const db = createTestDb().db as unknown as AnyDb;
  await seed(db);
  await editCard(db, 'k1', { back: '  Kuvvetin döndürme etkisi ' }, T);
  // İçeriğe dokunmak "kontrol et" notunu kaldırır.
  expect(await card(db)).toMatchObject({ back: 'Kuvvetin döndürme etkisi', status: 'active', localEditPending: true });
  await editCard(db, 'k1', { extra: '  ' }, T);

  const { api, calls } = fakeApi(() => [200, server({ back: 'Kuvvetin döndürme etkisi' })]);
  expect(await pushOutbox(api, db)).toEqual({ sent: 1, conflicts: 0, offline: false });
  expect(calls[0]).toMatchObject({
    method: 'PATCH',
    path: '/v1/cards/k1',
    body: { back: 'Kuvvetin döndürme etkisi', extra: null, base_version: 1 },
  });
  expect(await card(db)).toMatchObject({ version: 2, changeSeq: 50, localEditPending: false });
  expect(await db.select().from(schema.outbox)).toHaveLength(0);
});

test('çevrimdışında sıra korunur', async () => {
  const db = createTestDb().db as unknown as AnyDb;
  await seed(db);
  await editCard(db, 'k1', { front: 'Tork ne demek?' }, T);
  const { api } = fakeApi(() => [503, { type: 'x/unavailable', title: 'x', status: 503 }]);
  expect(await pushOutbox(api, db)).toMatchObject({ sent: 0, offline: true });
  const [row] = await db.select().from(schema.outbox);
  expect(row.attempts).toBe(1);
  expect((await card(db)).front).toBe('Tork ne demek?');
});

test('409: çakışma bekler; "benimki" güncel sürümle, "sunucudaki" yerel düzenlemeyi atar', async () => {
  const db = createTestDb().db as unknown as AnyDb;
  await seed(db);
  await editCard(db, 'k1', { front: 'Benim sorum' }, T);
  const theirs = server({ front: 'Sunucudaki soru', version: 3 });
  let mode: 'conflict' | 'ok' = 'conflict';
  const { api, calls } = fakeApi(() =>
    mode === 'conflict'
      ? [409, { type: 'x/version_conflict', title: 'x', status: 409, current: theirs }]
      : [200, server({ front: 'Benim sorum', version: 4 })],
  );
  expect(await pushOutbox(api, db)).toMatchObject({ sent: 0, conflicts: 1 });
  const c = await conflictFor(db, 'k1');
  expect(c?.mine.front).toBe('Benim sorum');
  expect(c?.theirs.front).toBe('Sunucudaki soru');
  // Çakışma beklerken tekrar gönderilmez.
  await pushOutbox(api, db);
  expect(calls).toHaveLength(1);

  await resolveConflict(db, 'k1', 'mine');
  mode = 'ok';
  expect(await pushOutbox(api, db)).toMatchObject({ sent: 1 });
  expect(calls[1].body).toMatchObject({ front: 'Benim sorum', base_version: 3 });
  expect(await card(db)).toMatchObject({ version: 4, localEditPending: false });

  // İkinci tur: bu kez sunucudakini seç.
  await editCard(db, 'k1', { front: 'Yine benim' }, T);
  mode = 'conflict';
  await pushOutbox(api, db);
  await resolveConflict(db, 'k1', 'theirs');
  expect(await card(db)).toMatchObject({ front: 'Sunucudaki soru', version: 3, localEditPending: false });
  expect(await conflictFor(db, 'k1')).toBeNull();
});

test('silme yerelde hemen, sunucuya sonra; düzenlemenin yerini alır', async () => {
  const db = createTestDb().db as unknown as AnyDb;
  await seed(db);
  await editCard(db, 'k1', { back: 'x' }, T);
  await deleteCard(db, 'k1', T);
  expect((await card(db)).status).toBe('deleted');
  const { api, calls } = fakeApi(() => [204, null]);
  expect(await pushOutbox(api, db)).toMatchObject({ sent: 1 });
  expect(calls.map((c) => c.method)).toEqual(['DELETE']);
  expect((await card(db)).localEditPending).toBe(false);
  await expect(editCard(db, 'k1', { back: 'y' }, T)).rejects.toThrow();
});
