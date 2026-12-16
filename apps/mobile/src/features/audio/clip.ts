/**
 * Kaynağı dinle (S2, README §8.5, Faz 7.1): kaynak kimliğinden oturum içi zamana, oradan
 * telefondaki kayıt dosyasına ve dosya içi konuma saf çevrim.
 *
 * Kural: ilk kaynak segmentinin başlangıcından 2 saniye önce başlar, 15 saniye çalar.
 * İçe aktarılan tek dosyalarda `durationMs` 0 olabilir (süre dosya sonuna dek açık sayılır);
 * parçalara bölünmüş kayıtlarda `offsetMs` + `durationMs` aralığı kullanılır.
 */
import { sourceStartMs } from '@/features/session/view';

export const CLIP_LEAD_MS = 2_000;
export const CLIP_DURATION_MS = 15_000;

export type LocalSegment = {
  seq: number;
  uri: string;
  offsetMs: number;
  durationMs: number;
};

export type ResolvedClip = {
  uri: string;
  /** Seçilen dosya içinde atlanacak konum (ms). */
  seekMs: number;
  /** Çalınacak süre (ms). */
  durationMs: number;
  /** Oturum zaman çizelgesinde çalmanın başladığı an (ms). */
  sessionStartMs: number;
};

/**
 * `sourceIds` listesindeki ilk döküm parçası (`sNNN`) kimliğinin başlangıç zamanını (ms) döner.
 * Tahta/not kimlikleri (`b*`, `n*`) ses taşımadığı için atlanır.
 */
export function firstSourceMs(sourceIds: readonly string[], startsSorted: readonly number[]): number | null {
  for (const id of sourceIds) {
    const ms = sourceStartMs(id, startsSorted);
    if (ms !== null) return ms;
  }
  return null;
}

/**
 * Oturum içi hedef an (`targetMs`) için çalınacak yerel dosyayı ve konumunu bulur.
 * `segments` boşsa ya da `targetMs` geçersizse `null`.
 */
export function resolveClip(
  segments: readonly LocalSegment[],
  targetMs: number,
  opts?: { leadMs?: number; durationMs?: number },
): ResolvedClip | null {
  if (!segments.length || !Number.isFinite(targetMs) || targetMs < 0) return null;
  const leadMs = Math.max(0, opts?.leadMs ?? CLIP_LEAD_MS);
  const wantMs = Math.max(1_000, opts?.durationMs ?? CLIP_DURATION_MS);
  const clipStart = Math.max(0, Math.round(targetMs - leadMs));

  const sorted = [...segments].sort((a, b) => a.offsetMs - b.offsetMs || a.seq - b.seq);

  // Önce `clipStart` anını doğrudan kapsayan parçayı ara.
  let chosen: LocalSegment | null = null;
  for (const seg of sorted) {
    if (seg.offsetMs > clipStart) break;
    const covers = seg.durationMs <= 0 || clipStart < seg.offsetMs + seg.durationMs;
    if (covers) chosen = seg;
  }

  // Parçalar arasında küçük bir boşluk varsa ya da süre son parçanın ötesindeyse en yakın önceki parça.
  if (!chosen) {
    for (const seg of sorted) {
      if (seg.offsetMs <= clipStart) chosen = seg;
      else break;
    }
  }

  // `clipStart` ilk parçanın başından önceyse ilk parçanın başına sar.
  if (!chosen) chosen = sorted[0];

  const seekMs = Math.max(0, clipStart - chosen.offsetMs);
  const playDuration =
    chosen.durationMs > 0 ? Math.min(wantMs, Math.max(1_000, chosen.durationMs - seekMs)) : wantMs;

  return {
    uri: chosen.uri,
    seekMs,
    durationMs: playDuration,
    sessionStartMs: clipStart,
  };
}
