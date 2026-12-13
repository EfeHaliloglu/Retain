/**
 * Eşleştirme mantığı (README §8.1, Faz 3.13), React'tan bağımsız:
 * QR veya elle girilen adres + token → doğrula → `GET /v1/me` ile sına → güvenli depoya yaz.
 * Token yalnızca `expo-secure-store`'da (Android Keystore) durur; günlüğe ve SQLite'a girmez.
 */
import { createApi, normalizeBaseUrl, unwrap, type Connection } from '@/api/client';
import { ApiError } from '@/api/errors';
import { meSchema, pairingPayloadSchema } from '@/api/schemas';
import type { components } from '@/api/schema';

export type Me = components['schemas']['Me'];

export type PairingProblem =
  | 'not_retain_qr'
  | 'bad_url'
  | 'insecure_url'
  | 'bad_token'
  | 'unauthorized'
  | 'unreachable'
  | 'server_error';

export class PairingError extends Error {
  constructor(readonly problem: PairingProblem) {
    super(problem);
    this.name = 'PairingError';
  }
}

/** QR içeriği (`python -m app.cli pair`). Retain QR'ı değilse `not_retain_qr`. */
export function parseQr(data: string): Connection {
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    throw new PairingError('not_retain_qr');
  }
  const p = pairingPayloadSchema.safeParse(raw);
  if (!p.success) throw new PairingError('not_retain_qr');
  return { baseUrl: normalizeBaseUrl(p.data.url), token: p.data.token };
}

/** Elle giriş. Şema yazılmadıysa `http://` varsayılır (yerel ağda en olası durum). */
export function parseManual(address: string, token: string): Connection {
  const trimmed = address.trim();
  if (!trimmed) throw new PairingError('bad_url');
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new PairingError('bad_url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new PairingError('bad_url');
  const t = token.trim();
  if (t.length < 20 || /\s/.test(t)) throw new PairingError('bad_token');
  return { baseUrl: normalizeBaseUrl(url.origin + url.pathname), token: t };
}

/** Sürüm APK'sında şifresiz HTTP yok (README §10); yalnızca `development` derlemesinde. */
export function checkTransport(conn: Connection, allowCleartext: boolean): void {
  if (!allowCleartext && conn.baseUrl.startsWith('http://')) throw new PairingError('insecure_url');
}

/** Sunucuya sorar; başarılıysa cihaz bilgisini döndürür. */
export async function verify(conn: Connection, fetchImpl?: typeof fetch): Promise<Me> {
  try {
    return await unwrap(createApi(conn, { fetch: fetchImpl }).GET('/v1/me'), meSchema);
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.unauthorized) throw new PairingError('unauthorized');
      if (e.kind === 'network' || e.kind === 'timeout') throw new PairingError('unreachable');
    }
    throw new PairingError('server_error');
  }
}
