/**
 * Sunucu istemcisi (Faz 3.12): `openapi-fetch` + üretilmiş tipler. Her istek token'ı taşır,
 * zaman aşımıyla kesilir; hatalar `ApiError` olur. Token günlüğe yazılmaz.
 */
import createClient, { type Middleware } from 'openapi-fetch';
import type { z } from 'zod';

import { createLogger } from '@/lib/logger';

import { ApiError, fromProblem } from './errors';
import type { paths } from './schema';

const log = createLogger('api');

export const REQUEST_TIMEOUT_MS = 20_000;

export type Connection = { baseUrl: string; token: string };

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function authMiddleware(token: string): Middleware {
  return {
    onRequest({ request }) {
      request.headers.set('Authorization', `Bearer ${token}`);
      return request;
    },
  };
}

/** `fetch` zaman aşımı ve ağ hatasını `ApiError`'a çevirir. */
function fetchWithTimeout(timeoutMs: number): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(input, { ...init, signal: init?.signal ?? controller.signal });
    } catch (e) {
      if (controller.signal.aborted) throw new ApiError('timeout', null, 'timeout', 'zaman aşımı');
      throw new ApiError('network', null, 'network', e instanceof Error ? e.message : 'ağ hatası');
    } finally {
      clearTimeout(timer);
    }
  };
}

export function createApi(conn: Connection, opts: { timeoutMs?: number; fetch?: typeof fetch } = {}) {
  const client = createClient<paths>({
    baseUrl: normalizeBaseUrl(conn.baseUrl),
    fetch: opts.fetch ?? fetchWithTimeout(opts.timeoutMs ?? REQUEST_TIMEOUT_MS),
  });
  client.use(authMiddleware(conn.token));
  return client;
}

export type Api = ReturnType<typeof createApi>;

type Result<T> = { data?: T; error?: unknown; response: Response };

/**
 * openapi-fetch sonucunu açar: hata varsa `ApiError` fırlatır; `schema` verilirse yanıtı doğrular.
 * Kullanım: `const me = await unwrap(api.GET('/v1/me'), meSchema)`.
 */
export async function unwrap<T, Z extends z.ZodType<T> = z.ZodType<T>>(
  call: Promise<Result<T>>,
  schema?: Z,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok || error !== undefined) {
    const err = fromProblem(response.status, error);
    log.warn(`${response.status} ${new URL(response.url || 'http://x').pathname}: ${err.code}`);
    throw err;
  }
  if (!schema) return data as T;
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    log.error('geçersiz yanıt', parsed.error.issues.slice(0, 3));
    throw new ApiError('invalid_response', response.status, 'invalid_response', 'sunucu yanıtı beklenen biçimde değil');
  }
  return parsed.data as T;
}
