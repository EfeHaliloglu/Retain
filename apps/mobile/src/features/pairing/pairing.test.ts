import { checkTransport, PairingError, parseManual, parseQr, verify } from './pairing';

const TOKEN = 'Zq3kP0aB9xYw-77LmNoPqRsTuVw';

function problem(e: unknown) {
  return e instanceof PairingError ? e.problem : e;
}

test('QR içeriği', () => {
  expect(parseQr(JSON.stringify({ v: 1, url: 'http://192.168.1.20:8000/', token: TOKEN }))).toEqual({
    baseUrl: 'http://192.168.1.20:8000',
    token: TOKEN,
  });
  for (const bad of ['https://example.com', '{"v":1}', JSON.stringify({ v: 1, url: 'x', token: TOKEN })]) {
    expect(problem(catchError(() => parseQr(bad)))).toBe('not_retain_qr');
  }
});

test('elle giriş', () => {
  expect(parseManual(' 192.168.1.20:8000 ', ` ${TOKEN} `)).toEqual({ baseUrl: 'http://192.168.1.20:8000', token: TOKEN });
  expect(parseManual('https://pc.tail1234.ts.net/', TOKEN).baseUrl).toBe('https://pc.tail1234.ts.net');
  expect(problem(catchError(() => parseManual('', TOKEN)))).toBe('bad_url');
  expect(problem(catchError(() => parseManual('ftp://x', TOKEN)))).toBe('bad_url');
  expect(problem(catchError(() => parseManual('pc:8000', 'kısa')))).toBe('bad_token');
  expect(problem(catchError(() => parseManual('pc:8000', 'iki parça token değeri burada')))).toBe('bad_token');
});

test('sürüm derlemesinde şifresiz HTTP yok', () => {
  const http = { baseUrl: 'http://192.168.1.20:8000', token: TOKEN };
  expect(() => checkTransport(http, true)).not.toThrow();
  expect(problem(catchError(() => checkTransport(http, false)))).toBe('insecure_url');
  expect(() => checkTransport({ ...http, baseUrl: 'https://pc.ts.net' }, false)).not.toThrow();
});

test('sunucu yanıtına göre hata', async () => {
  const conn = { baseUrl: 'http://srv', token: TOKEN };
  const json = (status: number, body: unknown) =>
    jest.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  await expect(
    verify(conn, json(200, { device_id: 'd', device_name: 'S24', limits: {}, providers: {}, server_version: '0.2' })),
  ).resolves.toMatchObject({ device_name: 'S24' });
  expect(problem(await verify(conn, json(401, { type: 'x/unauthorized' })).catch((e) => e))).toBe('unauthorized');
  expect(problem(await verify(conn, json(500, {})).catch((e) => e))).toBe('server_error');
  expect(problem(await verify(conn, json(200, { nope: true })).catch((e) => e))).toBe('server_error');
});

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}
