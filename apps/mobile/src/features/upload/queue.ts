/**
 * Yükleme kuyruğu durum makinesi (README §6.4, Faz 4.3). React'tan ve ağdan bağımsız: her işlem
 * eski görevi alır, yenisini döner. Görevler SQLite'ta durur (`upload_tasks`); uygulama
 * kapanıp açılınca `recover` yarım kalanları baştan alır.
 *
 * Durumlar: `pending → uploading → uploaded | failed`. Geçici hata (ağ, 5xx, 408, 429) üstel
 * geri çekilmeyle (2 s'den 5 dk'ya) kendiliğinden yeniden denenir; kalıcı hata (diğer 4xx)
 * kullanıcının "Tekrar dene"sini bekler.
 *
 * Sıra (oturum içinde): önce `session` (PUT), sonra içerik (`import`, `segment`'ler `seq`
 * sırasıyla, `image`, `notes`, `bookmarks`), en son `finalize`. Aynı anda en çok iki görev yüklenir.
 * `notes` ve `bookmarks` oturum başına tektir ve bütün listeyi gönderir; liste değişince görev
 * yeniden `pending` olur ve `seq` (sürüm) artar.
 */

export type TaskKind = 'session' | 'import' | 'segment' | 'image' | 'notes' | 'bookmarks' | 'finalize';
export type TaskState = 'pending' | 'uploading' | 'uploaded' | 'failed';

export type UploadTask = {
  id: string;
  sessionId: string;
  kind: TaskKind;
  /** Ses parçalarında `seq`; not ve işaret listesinde sürüm; diğerlerinde 0. */
  seq: number;
  /** Fotoğraf görevinde fotoğrafın kimliği. */
  ref: string | null;
  state: TaskState;
  attempts: number;
  /** Geri çekilmeden sonra yeniden denenebileceği an (ms). `failed` ve `null` ise kalıcı hata. */
  nextAt: number | null;
  lastError: string | null;
  createdAt: number;
};

export const MAX_CONCURRENT = 2;
export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** `attempts` başarısız denemeden sonra beklenecek süre: 2 s, 4 s, 8 s … en çok 5 dk. */
export function backoffMs(attempts: number): number {
  if (attempts <= 0) return 0;
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (attempts - 1));
}

const RANK: Record<TaskKind, number> = {
  session: 0,
  import: 1,
  segment: 1,
  image: 1,
  notes: 1,
  bookmarks: 1,
  finalize: 2,
};

function compare(a: UploadTask, b: UploadTask): number {
  return a.createdAt - b.createdAt || RANK[a.kind] - RANK[b.kind] || a.seq - b.seq || (a.id < b.id ? -1 : 1);
}

/** Aynı oturumda önce bitmesi gereken bir görev var mı? */
export function isBlocked(task: UploadTask, all: readonly UploadTask[]): boolean {
  if (task.kind === 'session') return false;
  return all.some(
    (o) =>
      o.sessionId === task.sessionId && o.id !== task.id && RANK[o.kind] < RANK[task.kind] && o.state !== 'uploaded',
  );
}

function isDue(task: UploadTask, now: number): boolean {
  if (task.state === 'pending') return task.nextAt === null || task.nextAt <= now;
  if (task.state === 'failed') return task.nextAt !== null && task.nextAt <= now;
  return false;
}

/** Şimdi başlatılacak görevler (çalışanlarla birlikte en çok `max`). */
export function pickNext(all: readonly UploadTask[], now: number, max = MAX_CONCURRENT): UploadTask[] {
  const running = all.filter((t) => t.state === 'uploading').length;
  const free = max - running;
  if (free <= 0) return [];
  return all
    .filter((t) => isDue(t, now) && !isBlocked(t, all))
    .sort(compare)
    .slice(0, free);
}

/** Bir sonraki kendiliğinden deneme anı; bekleyen yoksa `null`. Zamanlayıcı buna kurulur. */
export function nextWake(all: readonly UploadTask[], now: number): number | null {
  let best: number | null = null;
  for (const t of all) {
    if (t.nextAt === null || t.nextAt <= now) continue;
    if (t.state !== 'failed' && t.state !== 'pending') continue;
    if (best === null || t.nextAt < best) best = t.nextAt;
  }
  return best;
}

export function started(t: UploadTask): UploadTask {
  return { ...t, state: 'uploading' };
}

export function succeeded(t: UploadTask): UploadTask {
  return { ...t, state: 'uploaded', nextAt: null, lastError: null };
}

export function failed(t: UploadTask, now: number, error: string, retryable: boolean): UploadTask {
  const attempts = t.attempts + 1;
  return {
    ...t,
    state: 'failed',
    attempts,
    lastError: error,
    nextAt: retryable ? now + backoffMs(attempts) : null,
  };
}

/** Uygulama yükleme sırasında kapandıysa: yarım kalanlar baştan alınır. */
export function recover(t: UploadTask): UploadTask {
  return t.state === 'uploading' ? { ...t, state: 'pending', nextAt: null } : t;
}

/** Kullanıcının "Tekrar dene"si ya da bağlantının geri gelmesi: beklemeden dene. */
export function retryNow(t: UploadTask, resetAttempts = false): UploadTask {
  if (t.state !== 'failed' && t.state !== 'pending') return t;
  return {
    ...t,
    state: 'pending',
    nextAt: null,
    attempts: resetAttempts ? 0 : t.attempts,
  };
}

/** Bağlantı geri geldi: geri çekilmede bekleyen geçici hatalar hemen denenir (kalıcılar değil). */
export function onReconnect(t: UploadTask): UploadTask {
  return t.state === 'failed' && t.nextAt !== null ? retryNow(t) : t;
}

export type SessionUpload =
  | { kind: 'done' }
  | { kind: 'uploading'; done: number; total: number }
  | { kind: 'waiting'; error: string | null }
  | { kind: 'failed'; error: string };

/** Bir oturumun yükleme özeti (arşiv ve işleme ekranı için). */
export function sessionUpload(tasks: readonly UploadTask[]): SessionUpload {
  if (tasks.length === 0 || tasks.every((t) => t.state === 'uploaded')) return { kind: 'done' };
  const stuck = tasks.find((t) => t.state === 'failed' && t.nextAt === null);
  if (stuck) return { kind: 'failed', error: stuck.lastError ?? '' };
  if (tasks.some((t) => t.state === 'uploading')) {
    return {
      kind: 'uploading',
      done: tasks.filter((t) => t.state === 'uploaded').length,
      total: tasks.length,
    };
  }
  const retrying = tasks.find((t) => t.state === 'failed');
  return { kind: 'waiting', error: retrying?.lastError ?? null };
}

/** HTTP durumuna göre: geçici mi (kendiliğinden yeniden denenir) kalıcı mı? */
export function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}
