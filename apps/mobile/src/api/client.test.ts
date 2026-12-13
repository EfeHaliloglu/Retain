import { createApi, normalizeBaseUrl, unwrap } from './client';
import { ApiError } from './errors';
import { shouldRetry } from './query';
import { meSchema, pairingPayloadSchema, syncSchema } from './schemas';

const TOKEN = 'tok_0123456789abcdefghijklmn';

function respond(status: number, body: unknown, type = 'application/json') {
  return jest.fn(async (input: RequestInfo | URL) => {
    const req = input as Request;
    expect(req.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
  });
}

const me = {
  device_id: '01a26c41-ca68-7b8a-a061-41bc51baf3d2',
  device_name: 'S24',
  limits: { segment_mb: 25 },
  providers: { stt: 'groq', llm: 'anthropic' },
  server_version: '0.2.0',
};

test('adres normalleştirme', () => {
  expect(normalizeBaseUrl(' http://192.168.1.20:8000/ ')).toBe('http://192.168.1.20:8000');
});

test('başarılı yanıt doğrulanır ve token taşınır', async () => {
  const fetch = respond(200, me);
  const api = createApi({ baseUrl: 'http://srv:8000/', token: TOKEN }, { fetch });
  await expect(unwrap(api.GET('/v1/me'), meSchema)).resolves.toEqual(me);
  expect((fetch.mock.calls[0][0] as Request).url).toBe('http://srv:8000/v1/me');
});

test('RFC 9457 hatası ApiError olur', async () => {
  const fetch = respond(
    401,
    { type: 'https://retain.app/problems/unauthorized', title: 'Kimlik doğrulanamadı', status: 401 },
    'application/problem+json',
  );
  const api = createApi({ baseUrl: 'http://srv', token: TOKEN }, { fetch });
  const err = await unwrap(api.GET('/v1/me')).catch((e) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect(err).toMatchObject({ kind: 'http', status: 401, code: 'unauthorized', unauthorized: true });
  expect(err.retryable).toBe(false);
  expect(shouldRetry(0, err)).toBe(false);
});

test('beklenmeyen biçim reddedilir', async () => {
  const api = createApi({ baseUrl: 'http://srv', token: TOKEN }, { fetch: respond(200, { device_id: 1 }) });
  await expect(unwrap(api.GET('/v1/me'), meSchema)).rejects.toMatchObject({ kind: 'invalid_response' });
});

test('ağ hatası ve zaman aşımı tekrar denenebilir', async () => {
  const realFetch = global.fetch;
  global.fetch = jest.fn(() => Promise.reject(new TypeError('Network request failed')));
  const down = createApi({ baseUrl: 'http://srv', token: TOKEN });
  const net = await unwrap(down.GET('/v1/me')).catch((e) => e);
  expect(net).toMatchObject({ kind: 'network', retryable: true });
  expect(shouldRetry(0, net)).toBe(true);
  expect(shouldRetry(2, net)).toBe(false);

  global.fetch = jest.fn(
    (_i: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
      ),
  );
  const slow = createApi({ baseUrl: 'http://srv', token: TOKEN }, { timeoutMs: 20 });
  await expect(unwrap(slow.GET('/v1/me'))).rejects.toMatchObject({ kind: 'timeout', retryable: true });
  global.fetch = realFetch;
});

test('senkron yanıtı şeması', () => {
  const empty = {
    cards: [],
    concepts: [],
    courses: [],
    cursor: 0,
    deleted: [],
    has_more: false,
    notes: [],
    quiz_items: [],
    sessions: [],
    summaries: [],
  };
  expect(syncSchema.safeParse(empty).success).toBe(true);
  expect(
    syncSchema.safeParse({
      ...empty,
      sessions: [{ ...sessionFixture(), status: 'bilinmeyen' }],
    }).success,
  ).toBe(false);
  expect(syncSchema.safeParse({ ...empty, sessions: [sessionFixture()] }).success).toBe(true);
});

test('eşleştirme QR içeriği', () => {
  const ok = { v: 1, url: 'http://192.168.1.20:8000', token: TOKEN };
  expect(pairingPayloadSchema.safeParse(ok).success).toBe(true);
  expect(pairingPayloadSchema.safeParse({ ...ok, v: 2 }).success).toBe(false);
  expect(pairingPayloadSchema.safeParse({ ...ok, url: 'ftp://x' }).success).toBe(false);
  expect(pairingPayloadSchema.safeParse({ ...ok, token: 'kısa' }).success).toBe(false);
});

function sessionFixture() {
  return {
    card_lang_mode: 'source',
    study_outputs: true,
    change_seq: 3,
    course_id: null,
    created_at: '2026-12-13T08:00:00Z',
    duration_ms: 240000,
    error: null,
    expected_segments: 1,
    id: '01a26c41-ca68-7b8a-a061-41bc51baf3d2',
    live: false,
    mode: 'lecture',
    recorded_at: null,
    source_lang: 'tr',
    stats: {},
    status: 'ready',
    title: 'Fizik 1',
    updated_at: '2026-12-13T08:05:00Z',
  };
}
