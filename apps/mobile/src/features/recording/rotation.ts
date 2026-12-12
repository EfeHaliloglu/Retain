/**
 * Sessizlikte segment döndürme kararı (README §6.3, Plan A).
 *
 * Saf mantık: React Native'e bağımlı değildir, Jest ile test edilir.
 * Seviye örnekleri dBFS cinsindendir (0 = en yüksek, -160 = dijital sessizlik).
 */

export type RotationConfig = {
  /** Bu süreden kısa segment, sessizlik olsa bile döndürülmez. */
  minSegmentMs: number;
  /** Uygun sessizlik bulunamazsa segment en geç bu sürede döndürülür. */
  maxSegmentMs: number;
  /** Döndürme için gereken kesintisiz sessizlik süresi. */
  silenceMs: number;
  /** Seviye, gürültü tabanının bu kadar dB üstünün altındaysa "sessiz" sayılır. */
  silenceMarginDb: number;
  /** Gürültü tabanının hesaplandığı geriye dönük pencere. */
  floorWindowMs: number;
  /** Gürültü tabanı olarak kullanılan yüzdelik (0..1). */
  floorPercentile: number;
};

export const DEFAULT_ROTATION: RotationConfig = {
  minSegmentMs: 240_000,
  maxSegmentMs: 360_000,
  silenceMs: 700,
  silenceMarginDb: 6,
  floorWindowMs: 30_000,
  floorPercentile: 0.1,
};

export type LevelSample = { t: number; db: number };

export type RotationDecision = 'silence' | 'max' | null;

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

export class RotationDecider {
  private samples: LevelSample[] = [];
  private silenceStartedAt: number | null = null;

  constructor(private readonly config: RotationConfig = DEFAULT_ROTATION) {}

  /** Yeni bir seviye örneği ekler. Örnekler zaman sırasıyla gelmelidir. */
  push(sample: LevelSample): void {
    this.samples.push(sample);
    const cutoff = sample.t - this.config.floorWindowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) this.samples.shift();

    const floor = this.noiseFloor();
    const quiet = Number.isFinite(floor) && sample.db < floor + this.config.silenceMarginDb;
    if (quiet) {
      if (this.silenceStartedAt === null) this.silenceStartedAt = sample.t;
    } else {
      this.silenceStartedAt = null;
    }
  }

  noiseFloor(): number {
    return percentile(
      this.samples.map((s) => s.db),
      this.config.floorPercentile,
    );
  }

  /**
   * @param segmentStartedAt mevcut segmentin başladığı an (ms)
   * @param now şimdiki an (ms)
   */
  decide(segmentStartedAt: number, now: number): RotationDecision {
    const age = now - segmentStartedAt;
    if (age >= this.config.maxSegmentMs) return 'max';
    if (age < this.config.minSegmentMs) return null;
    if (this.silenceStartedAt !== null && now - this.silenceStartedAt >= this.config.silenceMs) {
      return 'silence';
    }
    return null;
  }

  /** Döndürmeden sonra çağrılır; gürültü tabanı geçmişi korunur, sessizlik sayacı sıfırlanır. */
  onRotated(): void {
    this.silenceStartedAt = null;
  }
}
