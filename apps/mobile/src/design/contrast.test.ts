import { contrastRatio, failures, pairs } from './contrast';
import { skies, skyForDate, skyForHour } from './tokens';

test('WCAG örnek değerleri', () => {
  expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  expect(contrastRatio('#FFFFFF', '#777777')).toBeCloseTo(contrastRatio('#777777', '#FFFFFF'), 10);
});

test('bütün metin/zemin çiftleri AA geçiyor', () => {
  expect(pairs().length).toBeGreaterThan(20);
  expect(failures()).toEqual([]);
});

test('saat gökleri sınırları', () => {
  expect(skyForHour(4).name).toBe('evening');
  expect(skyForHour(5).name).toBe('dawn');
  expect(skyForHour(9.99).name).toBe('dawn');
  expect(skyForHour(10).name).toBe('noon');
  expect(skyForHour(15).name).toBe('afternoon');
  expect(skyForHour(19).name).toBe('evening');
  expect(skyForHour(24).name).toBe('evening');
  expect(skyForHour(-1).name).toBe('evening');
  expect(skyForDate(new Date(2026, 11, 13, 8, 30)).name).toBe('dawn');
  for (const s of Object.values(skies)) expect(skyForHour(s.fromHour)).toBe(s);
});
