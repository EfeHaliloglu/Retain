/**
 * Kaydırarak derecelendirme (README §8.6): sola Tekrar, aşağı Zor, sağa İyi, yukarı Kolay.
 * Baskın eksen seçilir; eşik aşılmadıysa `null` (kart yerine döner). UI iş parçacığında çalışır.
 */
import type { Grade } from './fsrs';

export function gradeForSwipe(dx: number, dy: number, threshold: number): Grade | null {
  'worklet';
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < threshold) return null;
  if (ax >= ay) return dx < 0 ? 1 : 3;
  return dy > 0 ? 2 : 4;
}
