/**
 * Oturum ve arşiv ekranlarının saf yardımcıları (Faz 4.4, 4.6, 4.7): durum metni, kaynak
 * kimliğinden zaman, özet JSON'unun güvenli okunması.
 */
import type { SessionStatus } from '@/db/schema';
import type { SessionUpload } from '@/features/upload/queue';

export type ArchiveStatus =
  | { kind: 'ready' }
  | { kind: 'waiting' }
  | { kind: 'uploading'; progress: number | null }
  | { kind: 'retry' }
  | { kind: 'processing' }
  | { kind: 'failed' };

/** Arşiv satırının sağındaki durum. Yükleme bitmemişse o öne geçer. */
export function archiveStatus(
  status: SessionStatus,
  upload: SessionUpload,
  progress: number | null = null,
): ArchiveStatus {
  if (upload.kind === 'failed') return { kind: 'retry' };
  if (upload.kind === 'uploading') return { kind: 'uploading', progress };
  if (upload.kind === 'waiting') return { kind: 'waiting' };
  if (status === 'ready' || status === 'partial') return { kind: 'ready' };
  if (status === 'failed') return { kind: 'failed' };
  return { kind: 'processing' };
}

export const isReady = (s: SessionStatus) => s === 'ready' || s === 'partial';

/** `s012` → dökümün `start_ms` sırasına göre 13. parçasının başlangıcı. Tahta/not kimliği `null`. */
export function sourceStartMs(id: string, startsSorted: readonly number[]): number | null {
  const m = /^s(\d+)$/.exec(id);
  if (!m) return null;
  return startsSorted[Number(m[1])] ?? null;
}

export type Chapter = { title: string; summary: string; startId: string };
export type Sourced = { text: string; sourceIds: string[] };
export type Formula = { latex: string; meaning: string };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function readChapters(raw: readonly Record<string, unknown>[]): Chapter[] {
  return raw
    .map((c) => ({
      title: str(c.title),
      summary: str(c.summary),
      startId: str(c.start_id),
    }))
    .filter((c) => c.title);
}

export function readSourced(raw: readonly Record<string, unknown>[]): Sourced[] {
  return raw.map((k) => ({ text: str(k.text), sourceIds: strs(k.source_ids) })).filter((k) => k.text);
}

export function readFormulas(raw: readonly Record<string, unknown>[]): Formula[] {
  return raw.map((f) => ({ latex: str(f.latex), meaning: str(f.meaning) })).filter((f) => f.latex);
}
