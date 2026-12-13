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

export type Action = { task: string; owner: string | null; due: string | null };
export type Meeting = { decisions: Sourced[]; actions: Action[]; openQuestions: Sourced[] };

const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];
const optStr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/** Toplantı modunun özeti (README §5.2): boşsa `null`. */
export function readMeeting(raw: Record<string, unknown> | null): Meeting | null {
  if (!raw) return null;
  const m: Meeting = {
    decisions: readSourced(list(raw.decisions)),
    actions: list(raw.action_items)
      .map((a) => ({ task: str(a.task), owner: optStr(a.owner), due: optStr(a.due) }))
      .filter((a) => a.task),
    openQuestions: readSourced(list(raw.open_questions)),
  };
  return m.decisions.length || m.actions.length || m.openQuestions.length ? m : null;
}

export type TimelineSeg = { startMs: number; idx: number; text: string };
export type TimelineNote = { id: string; atMs: number | null; text: string };
export type TimelineBoard = { id: string; atMs: number | null; contentMd: string; uncertain: boolean };

export type TimelineEntry =
  | { kind: 'seg'; key: string; startMs: number; text: string }
  | { kind: 'note'; key: string; atMs: number | null; text: string }
  | { kind: 'board'; key: string; atMs: number | null; text: string; uncertain: boolean };

/**
 * Döküm, kullanıcı notları ve tahta notları tek akışta (README §8.5, Faz 5.10). Zamanı olan not,
 * kendi anından sonra başlayan ilk cümlenin önüne girer (o an konuşulan cümlenin hemen ardına);
 * zamanı olmayanlar (yalnızca not ya da yalnızca fotoğraf oturumu) en başta durur.
 */
export function buildTimeline(
  segs: readonly TimelineSeg[],
  notes: readonly TimelineNote[],
  boards: readonly TimelineBoard[],
): TimelineEntry[] {
  const extras: (TimelineEntry & { at: number })[] = [
    ...boards.map((b) => ({
      kind: 'board' as const,
      key: `b${b.id}`,
      atMs: b.atMs,
      text: b.contentMd,
      uncertain: b.uncertain,
      at: b.atMs ?? -1,
    })),
    ...notes.map((n) => ({ kind: 'note' as const, key: `n${n.id}`, atMs: n.atMs, text: n.text, at: n.atMs ?? -1 })),
  ].sort((a, b) => a.at - b.at);
  const out: TimelineEntry[] = [];
  let e = 0;
  const flush = (until: number) => {
    while (e < extras.length && extras[e].at < until) {
      const { at: _at, ...entry } = extras[e++];
      out.push(entry);
    }
  };
  for (const s of segs) {
    flush(s.startMs);
    out.push({ kind: 'seg', key: `s${s.idx}`, startMs: s.startMs, text: s.text });
  }
  flush(Infinity);
  return out;
}

/** Arşiv katmanının kalınlığı (README §7.5): en az 56 dp, dakika başına 1 dp, en çok 200 dp. */
export function layerHeight(durationMs: number | null): number {
  const min = durationMs ? durationMs / 60_000 : 0;
  return Math.round(Math.min(200, 56 + min));
}

/** Arşiv araması: her kelime başlıkta, ders adında ya da özette geçmeli (Türkçe büyük/küçük harf). */
export function matchesQuery(fields: readonly (string | null | undefined)[], query: string, locale = 'tr-TR'): boolean {
  const words = query.toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fields.filter(Boolean).join('\n').toLocaleLowerCase(locale);
  return words.every((w) => hay.includes(w));
}
