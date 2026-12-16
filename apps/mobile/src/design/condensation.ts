/**
 * Yoğuşma planlayıcısı (README §7.6, Faz 8.1):
 * - Bulutlar 600 ms'de koyulaşır.
 * - Kart sayısı kadar damla (en fazla 24) farklı gecikmelerle ufuktan geçer.
 * - Zemine değen damla, kart levhasına dönüşür.
 * - Toplam süre kesinlikle `duration.condensationMax` (2 200 ms) altında kalır.
 */
import { duration, motion } from './motion';

export type DropPlan = {
  id: number;
  x: number;
  startY: number;
  endY: number;
  delayMs: number;
  fallMs: number;
  morphMs: number;
  slabWidth: number;
  slabHeight: number;
};

export function condensationDropCount(cardCount: number): number {
  if (!Number.isFinite(cardCount) || cardCount <= 0) return 0;
  return Math.min(motion.condensationMaxDrops, Math.floor(cardCount));
}

const GOLDEN_FRAC = 0.61803398875;

/**
 * Her damlanın konum ve zamanlama planını üretir. Deterministiktir (rastgelelik yok).
 * Bütün damlalar `duration.condensationMax` (2 200 ms) içinde düşüp levhaya dönüşür.
 */
export function planCondensationDrops(
  cardCount: number,
  width: number,
  horizonY: number,
  height: number,
): DropPlan[] {
  const count = condensationDropCount(cardCount);
  if (count === 0 || width <= 40 || height <= horizonY + 40) return [];

  const padX = 28;
  const usableW = Math.max(40, width - padX * 2);
  const groundH = Math.max(60, height - horizonY - 48);

  const fallMs = 520;
  const morphMs = 280;
  const firstStart = 240;
  const latestStart = Math.max(firstStart, duration.condensationMax - fallMs - morphMs);
  const staggerSpan = latestStart - firstStart;

  const drops: DropPlan[] = [];
  for (let i = 0; i < count; i++) {
    // Altın oran dağılımı: damlalar soldan sağa mekanik bir sıra yerine doğal dağılır.
    const u = ((i + 0.5) * GOLDEN_FRAC) % 1;
    const x = padX + u * usableW;
    const rowFrac = count === 1 ? 0.35 : (i % 4) / 4;
    const endY = horizonY + 36 + rowFrac * Math.min(groundH * 0.65, 220);
    const delayMs =
      count === 1 ? firstStart : Math.round(firstStart + (i / (count - 1)) * staggerSpan);

    drops.push({
      id: i,
      x: Math.round(x),
      startY: Math.round(horizonY - 10),
      endY: Math.round(endY),
      delayMs,
      fallMs,
      morphMs,
      slabWidth: 44,
      slabHeight: 16,
    });
  }
  return drops;
}
