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
