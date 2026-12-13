import { contrastRatio } from './contrast';
import { BLEND_MINUTES, mix, skyColorsAt } from './sky';
import { skies } from './tokens';

test('mix uçları ve ortası', () => {
  expect(mix('#000000', '#FFFFFF', 0)).toBe('#000000');
  expect(mix('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
  expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  expect(mix('#000000', '#FFFFFF', 2)).toBe('#FFFFFF');
});

test('palet ortasında saf renk, sınırda bir sonraki palet', () => {
  expect(skyColorsAt(12 * 60).top).toBe(skies.noon.top);
  expect(skyColorsAt(15 * 60).top).toBe(skies.afternoon.top);
  expect(skyColorsAt(3 * 60).top).toBe(skies.evening.top);
  // gece yarısını aşan akşam paleti 05:00'te şafağa geçer
  expect(skyColorsAt(5 * 60 - 1).palette).toBe(skies.dawn);
  expect(skyColorsAt(5 * 60 - BLEND_MINUTES).top).toBe(skies.evening.top);
});

test('geçiş yavaş: dakikada küçük adım', () => {
  for (let m = 0; m < 1440; m++) {
    const a = skyColorsAt(m).top;
    const b = skyColorsAt(m + 1).top;
    const step = Math.max(
      ...[1, 3, 5].map((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))),
    );
    expect([m, step <= 6]).toEqual([m, true]);
  }
});

test('gök metni: geçiş dışında AA, geçişte en az 3:1 (iki uçta da)', () => {
  const starts = Object.values(skies).map((s) => s.fromHour * 60);
  for (let m = 0; m < 1440; m++) {
    const c = skyColorsAt(m);
    const ratio = Math.min(contrastRatio(c.text, c.top), contrastRatio(c.text, c.horizon));
    const blending = starts.some((b) => (b - m + 1440) % 1440 > 0 && (b - m + 1440) % 1440 < BLEND_MINUTES);
    expect([m, ratio >= (blending ? 3 : 4.5)]).toEqual([m, true]);
  }
});
