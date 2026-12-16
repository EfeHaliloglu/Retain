import { en } from './en';
import { tr } from './tr';

function keys(o: object, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : keys(v as object, `${prefix}${k}.`),
  );
}

test('tr ve en aynı anahtarlara sahip', () => {
  expect(keys(en).sort()).toEqual(keys(tr).sort());
});

test('boş metin yok', () => {
  for (const s of [tr, en]) {
    const walk = (o: object): string[] =>
      Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : walk(v as object)));
    expect(walk(s).filter((v) => !v.trim())).toEqual([]);
  }
});

test('README §7.10: orta nokta meta satırı ve düğmede ok yok', () => {
  const walk = (o: object): string[] =>
    Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : walk(v as object)));
  for (const v of walk(tr)) {
    expect([v, / · /.test(v) || /→\s*$/.test(v)]).toEqual([v, false]);
  }
});

test('README §7.9 & §7.10: emoji, özür ve belirsiz düğme metni yok', () => {
  const walk = (o: object): string[] =>
    Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : walk(v as object)));
  const vague = new Set(['tamam', 'gönder', 'ok', 'submit']);
  for (const dict of [tr, en]) {
    for (const v of walk(dict)) {
      expect([v, /\p{Extended_Pictographic}/u.test(v)]).toEqual([v, false]);
      expect([v, vague.has(v.trim().toLocaleLowerCase('tr-TR'))]).toEqual([v, false]);
      expect([v, /\b(özür|üzgün|maalesef|sorry)\b/i.test(v)]).toEqual([v, false]);
    }
  }
});

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'de' }] }));

test('cihaz dili Türkçe değilse İngilizce', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- mock sonrası yükleme
  const { pickLang, lang, strings } = require('./index') as typeof import('./index');
  expect(pickLang(['tr'])).toBe('tr');
  expect(pickLang(['TR'])).toBe('tr');
  expect(pickLang(['de', 'tr'])).toBe('en');
  expect(pickLang([])).toBe('en');
  expect(lang).toBe('en');
  expect(strings).toBe(en);
});

test('yüzde biçimi dile göre', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- mock sonrası yükleme
  const { formatPercent } = require('./index') as typeof import('./index');
  expect(formatPercent(0.35, 'tr')).toBe('%35');
  expect(formatPercent(0.35, 'en')).toBe('35%');
  expect(formatPercent(1, 'en')).toBe('100%');
});

test('yer tutucu, gün ve süre biçimi', () => {
  const { fill, formatClock, formatDay } = jest.requireActual<typeof import('.')>('.');
  expect(fill('{n} kart, {x}', { n: 12 })).toBe('12 kart, {x}');
  expect(formatClock(252_000)).toBe('04:12');
  expect(formatClock(3_852_000)).toBe('1:04:12');
  const now = new Date(2026, 11, 13);
  expect(formatDay(new Date(2026, 11, 12), 'tr', now)).toBe('12 Aralık');
  expect(formatDay(new Date(2025, 0, 3), 'en', now)).toBe('3 January 2025');
});
