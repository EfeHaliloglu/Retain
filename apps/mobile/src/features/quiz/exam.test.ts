import { pickExam } from './exam';

/** Tohumlu, tekrarlanabilir rastgele. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const items = [
  ...Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, sessionId: 'A' })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: `b${i}`, sessionId: 'B' })),
  ...Array.from({ length: 1 }, (_, i) => ({ id: `c${i}`, sessionId: 'C' })),
];

test('her oturum temsil edilir; az soru veren oturum bitince diğerleri doldurur', () => {
  const out = pickExam(items, new Map(), 8, seeded());
  expect(out).toHaveLength(8);
  const per = (s: string) => out.filter((i) => i.sessionId === s).length;
  expect(per('C')).toBe(1);
  expect(per('B')).toBe(3);
  expect(per('A')).toBe(4);
  expect(new Set(out.map((i) => i.id)).size).toBe(8);
});

test('oturum içinde önce yanlışlar, sonra hiç sorulmamışlar', () => {
  const last = new Map<string, boolean>([
    ['a0', true],
    ['a1', true],
    ['a2', false],
    ['a3', true],
  ]);
  const onlyA = items.filter((i) => i.sessionId === 'A');
  for (let seed = 1; seed < 20; seed++) {
    const out = pickExam(onlyA, last, 3, seeded(seed)).map((i) => i.id);
    expect(out).toContain('a2');
    // Doğru cevaplanmışlar, sorulmamışlar bitmeden gelmez.
    expect(out.some((id) => ['a0', 'a1', 'a3'].includes(id))).toBe(false);
  }
});

test('istenenden az soru varsa hepsi', () => {
  expect(pickExam(items.slice(10), new Map(), 30)).toHaveLength(4);
  expect(pickExam([], new Map(), 10)).toEqual([]);
});
