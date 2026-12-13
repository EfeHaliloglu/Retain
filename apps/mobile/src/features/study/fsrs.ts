/**
 * FSRS adaptörü (Faz 6.1, README §6.6). Kurulu `ts-fsrs` 6.x, FSRS-7 modeli.
 *
 * - Zamanlayıcı eşzamanlı kurulur: `DefaultScheduler()` modeli dinamik `import()` ile yükler ve
 *   async'tir; aynı ara katmanlarla `defineScheduler` kullanıp modeli doğrudan içe aktarıyoruz.
 * - `allowModelOverride: false`: yeni kartta klasik öğrenme adımları (Tekrar 1 dk, Zor 6 dk, İyi
 *   10 dk); FSRS-7'nin varsayılanı yeni kartı "İyi" ile doğrudan günlere atıyor, ders kartında
 *   aynı oturumda ikinci bir görüş daha iyi.
 * - Bulanıklık açık (README §6.6); tohum kart kimliğinden geldiği için sonuç tekrarlanabilir.
 * - Kart JSON'da saklanır; `dueAt` ve `lastReviewAt` okunurken yeniden `Date` olur.
 */
import {
  dateChrono,
  defaultLearningSteps,
  defaultRelearningSteps,
  DEFAULT_MAXIMUM_INTERVAL,
  defineScheduler,
  Rating,
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware,
} from 'ts-fsrs';
import { FSRS7_DEFAULT_WEIGHTS, FSRS7Model } from 'ts-fsrs/models/fsrs-7';

const definition = defineScheduler({ model: FSRS7Model, chrono: dateChrono }).use(
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
);

export type Scheduler = ReturnType<typeof definition.create>;
export type FsrsCard = ReturnType<Scheduler['newCard']>;
export type Grade = 1 | 2 | 3 | 4;
export const GRADES: readonly Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[];

/** Hedef hatırlama oranı sınırları (README §6.6). */
export const RETENTION_MIN = 0.85;
export const RETENTION_MAX = 0.95;
export const RETENTION_DEFAULT = 0.9;

export const State = { New: 0, Learning: 1, Review: 2, Relearning: 3 } as const;

const cache = new Map<number, Scheduler>();

export function getScheduler(retention = RETENTION_DEFAULT): Scheduler {
  const r = Math.min(RETENTION_MAX, Math.max(RETENTION_MIN, Math.round(retention * 100) / 100));
  let s = cache.get(r);
  if (!s) {
    s = definition.create({
      config: {
        fractionalDays: true,
        weights: [...FSRS7_DEFAULT_WEIGHTS],
        enableShortTerm: true,
        desiredRetention: r,
        learningSteps: [...defaultLearningSteps],
        relearningSteps: [...defaultRelearningSteps],
        allowModelOverride: false,
        enableFuzz: true,
        maximumInterval: DEFAULT_MAXIMUM_INTERVAL,
      },
    });
    cache.set(r, s);
  }
  return s;
}

/** JSON'dan okunan kart: tarih alanları `Date` olmalı (zamanlayıcı doğrular). */
export function reviveCard(raw: Record<string, unknown>): FsrsCard {
  const date = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string | number));
  return { ...raw, dueAt: date(raw.dueAt), lastReviewAt: date(raw.lastReviewAt) } as unknown as FsrsCard;
}

export function toJson(card: FsrsCard | Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(card)) as Record<string, unknown>;
}

export function newCard(s: Scheduler, cardId: string, now: Date): FsrsCard {
  return s.newCard({ now, cardId });
}

/** Dört derece için bir sonraki vade (düğme altındaki aralık önizlemesi). */
export function previewDue(s: Scheduler, card: FsrsCard, now: Date): Record<Grade, Date> {
  const out = {} as Record<Grade, Date>;
  for (const p of s.preview({ card, now })) out[p.grade as Grade] = new Date(p.card.dueAt as unknown as Date);
  return out;
}

export function review(s: Scheduler, card: FsrsCard, grade: Grade, now: Date) {
  const r = s.review({ card, grade, now });
  return { card: r.card as FsrsCard, revlog: r.revlog as unknown as Record<string, unknown> };
}

/** Bugünkü hatırlanma olasılığı (0–1); hiç çalışılmamış kartta `null` (hafıza haritası, §8.7). */
export function retrievability(s: Scheduler, card: FsrsCard, now: Date): number | null {
  if (!card.lastReviewAt) return null;
  const elapsed = s.chrono.difference(card.lastReviewAt as unknown as Date, now);
  return s.model.forgettingCurve(card as never, elapsed);
}

/** Aralık metni için birim ve sayı: "1 dk", "10 dk", "3 sa", "4 g", "2 ay", "1,5 y". */
export function intervalParts(ms: number): { n: number; unit: 'min' | 'hour' | 'day' | 'month' | 'year' } {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return { n: min, unit: 'min' };
  const hours = Math.round(min / 60);
  if (hours < 24) return { n: hours, unit: 'hour' };
  const days = Math.round(hours / 24);
  if (days < 31) return { n: days, unit: 'day' };
  if (days < 365) return { n: Math.round(days / 30), unit: 'month' };
  return { n: Math.round((days / 365) * 10) / 10, unit: 'year' };
}
