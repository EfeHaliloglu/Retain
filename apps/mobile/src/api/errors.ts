/**
 * Sunucu hataları RFC 9457 `application/problem+json`; `type` sonundaki kısa kod
 * (`segment_conflict`, `unauthorized` …) mesaj seçimi içindir. Ağ hatası ve zaman aşımı da
 * aynı sınıfla temsil edilir, böylece ekranlar tek bir yerde karar verir.
 */

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'invalid_response';

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number | null,
    readonly code: string,
    message: string,
    readonly detail?: string,
    /** Problem gövdesinin tamamı (ör. `409`'da sunucudaki kart: `current`). */
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Tekrar denemek düzeltebilir mi: ağ, zaman aşımı, 408/429/5xx. */
  get retryable(): boolean {
    if (this.kind === 'network' || this.kind === 'timeout') return true;
    return this.status === 408 || this.status === 429 || (this.status ?? 0) >= 500;
  }

  /** Eşleşme geçersiz: token iptal edilmiş veya yanlış. */
  get unauthorized(): boolean {
    return this.status === 401;
  }
}

type Problem = { type?: unknown; title?: unknown; detail?: unknown; status?: unknown };

export function fromProblem(status: number, body: unknown): ApiError {
  const p = (body && typeof body === 'object' ? body : {}) as Problem;
  const type = typeof p.type === 'string' ? p.type : '';
  const code = type.split('/').pop() || `http_${status}`;
  const title = typeof p.title === 'string' ? p.title : `HTTP ${status}`;
  const detail = typeof p.detail === 'string' ? p.detail : undefined;
  return new ApiError('http', status, code, title, detail, body);
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}
