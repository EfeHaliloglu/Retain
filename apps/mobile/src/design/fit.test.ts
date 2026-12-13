import { splitsWord } from './fit';

const l = (...t: string[]) => t.map((text) => ({ text }));

test('kelime ortasında bölünme', () => {
  expect(splitsWord(l('Design sh', 'owroom'))).toBe(true);
  expect(splitsWord(l('Design ', 'showroom'))).toBe(false);
  expect(splitsWord(l('Tasarım ', 'vitrini'))).toBe(false);
  expect(splitsWord(l('Eşleştir', 'me'))).toBe(true);
  expect(splitsWord(l('yarı-', 'iletken'))).toBe(false);
  expect(splitsWord(l('Tek satır'))).toBe(false);
  expect(splitsWord([])).toBe(false);
});
