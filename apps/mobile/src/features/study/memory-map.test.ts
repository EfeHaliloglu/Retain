import {
  classifyCard,
  dotOpacity,
  layoutMemoryMap,
  pickFadingCards,
  pickRegionCards,
  summarizeMemoryMap,
  type MemoryCard,
} from './memory-map';

const sample: MemoryCard[] = [
  { id: 'c1', sessionId: 's1', sessionAt: 1000, retrievability: 0.35 },
  { id: 'c2', sessionId: 's1', sessionAt: 1000, retrievability: 0.92 },
  { id: 'c3', sessionId: 's2', sessionAt: 2000, retrievability: null },
  { id: 'c4', sessionId: 's2', sessionAt: 2000, retrievability: 0.62 },
  { id: 'c5', sessionId: 's3', sessionAt: 3000, retrievability: 0.88 },
  { id: 'c6', sessionId: 's3', sessionAt: 3000, retrievability: 0.48 },
];

describe('memory-map', () => {
  it('hatırlanma olasılığını sınıflar ve opaklığa çevirir', () => {
    expect(classifyCard(0.9)).toBe('fresh');
    expect(classifyCard(0.5)).toBe('fading');
    expect(classifyCard(null)).toBe('unseen');
    expect(dotOpacity(1)).toBeCloseTo(1, 5);
    expect(dotOpacity(0)).toBeCloseTo(0.18, 5);
    expect(dotOpacity(null)).toBeCloseTo(0.35, 5);
  });

  it('özet sayıları doğru hesaplar', () => {
    expect(summarizeMemoryMap(sample)).toEqual({ total: 6, reviewed: 5, fading: 3, unseen: 1 });
  });

  it('kartları sınırlar içinde ve kronolojik sırayla yerleştirir', () => {
    const dots = layoutMemoryMap(sample, 300, 140, 14);
    expect(dots).toHaveLength(6);
    for (const d of dots) {
      expect(d.x).toBeGreaterThanOrEqual(14);
      expect(d.x).toBeLessThanOrEqual(286);
      expect(d.y).toBeGreaterThanOrEqual(14);
      expect(d.y).toBeLessThanOrEqual(126);
    }
    // İlk oturumdaki kartlar son oturumdakilerden solda (veya aynı sütunda)
    expect(dots[0].x).toBeLessThanOrEqual(dots[dots.length - 1].x);
  });

  it('bölgeye dokununca yakındaki kartları en zayıftan başlayarak seçer', () => {
    const dots = layoutMemoryMap(sample, 300, 140, 14);
    const left = dots[0];
    const picked = pickRegionCards(dots, left.x, left.y, 120, 3);
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.length).toBeLessThanOrEqual(3);
    // En zayıf kart (c1: 0.35) başta gelir
    expect(picked[0]).toBe('c1');
  });

  it('dokunulan yerde hiç nokta yoksa en yakın noktaları döner', () => {
    const dots = layoutMemoryMap(sample, 300, 140, 14);
    const picked = pickRegionCards(dots, 999, 999, 5, 2);
    expect(picked).toHaveLength(2);
  });

  it('pickFadingCards yalnızca solanları en zayıf sırada döner', () => {
    expect(pickFadingCards(sample)).toEqual(['c1', 'c6', 'c4']);
  });
});
