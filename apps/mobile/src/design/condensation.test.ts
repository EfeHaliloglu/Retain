import { condensationDropCount, planCondensationDrops } from './condensation';
import { duration, motion } from './motion';

describe('Yoğuşma (Faz 8.1)', () => {
  it('damla sayısını en fazla 24 ile sınırlar', () => {
    expect(condensationDropCount(0)).toBe(0);
    expect(condensationDropCount(-5)).toBe(0);
    expect(condensationDropCount(7)).toBe(7);
    expect(condensationDropCount(24)).toBe(24);
    expect(condensationDropCount(120)).toBe(motion.condensationMaxDrops);
  });

  it('bütün damlalar 2,2 saniye içinde düşüp levhaya dönüşür', () => {
    const drops = planCondensationDrops(40, 390, 180, 844);
    expect(drops).toHaveLength(24);
    for (const d of drops) {
      expect(d.delayMs + d.fallMs + d.morphMs).toBeLessThanOrEqual(duration.condensationMax);
      expect(d.x).toBeGreaterThanOrEqual(28);
      expect(d.x).toBeLessThanOrEqual(362);
      expect(d.endY).toBeGreaterThan(d.startY);
    }
  });

  it('tek kart için geçerli ve zaman sınırı içinde bir plan üretir', () => {
    const drops = planCondensationDrops(1, 360, 160, 720);
    expect(drops).toHaveLength(1);
    expect(drops[0].delayMs + drops[0].fallMs + drops[0].morphMs).toBeLessThanOrEqual(duration.condensationMax);
  });

  it('boş kart listesi veya dar ekranda boş plan döner', () => {
    expect(planCondensationDrops(0, 390, 180, 844)).toEqual([]);
    expect(planCondensationDrops(10, 20, 180, 844)).toEqual([]);
  });
});
