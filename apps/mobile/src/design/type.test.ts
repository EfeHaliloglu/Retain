import { fontAssets, font } from './fonts';
import { fontSize } from './tokens';
import { type } from './type';

const loaded = new Set(Object.keys(fontAssets));

test('her tip stili yüklenen bir kesiti kullanıyor', () => {
  for (const [name, style] of Object.entries(type)) {
    expect([name, loaded.has(style.fontFamily)]).toEqual([name, true]);
  }
});

test('font adları ile varlık listesi aynı', () => {
  const names = [
    ...Object.values(font.anybody).flatMap((w) => Object.values(w)),
    ...Object.values(font.literata),
  ];
  expect(new Set(names)).toEqual(loaded);
});

test('README §7.4 ölçeği', () => {
  const scale = [12, 14, 16, 18, 21, 24, 36, 48, 72];
  for (const size of Object.values(fontSize)) {
    // gövde metni 17: README tablosunda serif için ölçek dışı bilinçli değer
    if (size !== 17) expect(scale).toContain(size);
  }
  expect(type.timer.fontVariant).toEqual(['tabular-nums']);
});

test('büyük yazı ayarında sabit satır yüksekliği bırakılır', () => {
  const { forFontScale } = jest.requireActual<typeof import('./type')>('./type');
  const body = { fontSize: 17, lineHeight: 27 };
  expect(forFontScale(body, 1)).toBe(body);
  expect(forFontScale(body, 0.85)).toBe(body);
  expect(forFontScale(body, 2)).toEqual({ fontSize: 17 });
  expect(forFontScale({ fontSize: 17 }, 2)).toEqual({ fontSize: 17 });
});
