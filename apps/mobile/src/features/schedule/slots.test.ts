import { checkSlot, courseAt, formatHm, parseHm, sortSlots, weekdayOf, type Slot } from './slots';

const slot = (id: string, weekday: number, start: string, end: string, courseId = id): Slot => ({
  id,
  courseId,
  weekday,
  startMin: parseHm(start)!,
  endMin: parseHm(end)!,
});

test('saat girişi', () => {
  expect(parseHm('09:30')).toBe(570);
  expect(parseHm('9.30')).toBe(570);
  expect(parseHm('930')).toBe(570);
  expect(parseHm('9')).toBe(540);
  expect(parseHm('1405')).toBe(845);
  expect(parseHm('24:00')).toBeNull();
  expect(parseHm('9:7')).toBeNull();
  expect(parseHm('abc')).toBeNull();
  expect(formatHm(570)).toBe('09:30');
});

test('hafta günü pazartesiden başlar', () => {
  expect(weekdayOf(new Date(2026, 11, 14))).toBe(1); // 14 Aralık 2026 Pazartesi
  expect(weekdayOf(new Date(2026, 11, 13))).toBe(7); // Pazar
});

test('o saatin dersi; 15 dk önceden seçilir, bitişte bırakılır', () => {
  const slots = [
    slot('fizik', 1, '09:00', '10:50'),
    slot('kimya', 1, '11:00', '12:50'),
    slot('mat', 2, '09:00', '10:50'),
  ];
  const at = (h: number, m: number) => new Date(2026, 11, 14, h, m);
  expect(courseAt(slots, at(8, 44))).toBeNull();
  expect(courseAt(slots, at(8, 45))).toBe('fizik');
  expect(courseAt(slots, at(10, 49))).toBe('fizik');
  // 10:50–11:00 arası: kimya 15 dk kuralıyla seçilir.
  expect(courseAt(slots, at(10, 50))).toBe('kimya');
  expect(courseAt(slots, at(13, 0))).toBeNull();
});

test('çakışan ve ters saatler reddedilir', () => {
  const others = [slot('a', 1, '09:00', '10:50')];
  expect(checkSlot({ weekday: 1, startMin: 600, endMin: 540 }, others)).toBe('end_before_start');
  expect(checkSlot({ weekday: 1, startMin: 600, endMin: 720 }, others)).toBe('overlap');
  expect(checkSlot({ weekday: 1, startMin: 650, endMin: 720 }, others)).toBeNull();
  expect(checkSlot({ weekday: 2, startMin: 540, endMin: 600 }, others)).toBeNull();
  expect(checkSlot({ id: 'a', weekday: 1, startMin: 540, endMin: 600 }, others)).toBeNull();
});

test('program gün ve saate göre sıralı', () => {
  const s = sortSlots([slot('b', 2, '09:00', '10:00'), slot('c', 1, '13:00', '14:00'), slot('a', 1, '09:00', '10:00')]);
  expect(s.map((x) => x.id)).toEqual(['a', 'c', 'b']);
});
