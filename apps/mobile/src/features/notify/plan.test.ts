import { classTrigger, expoWeekday, reminderTimes, reviewReminders } from './plan';

const now = new Date(2026, 11, 14, 18, 0); // pazartesi 18:00
const at = (d: number, h = 20) => new Date(2026, 11, d, h, 0);

test('hatırlatma anları: bugünün saati geçmediyse bugünden başlar', () => {
  expect(reminderTimes(now, 20 * 60, 3)).toEqual([at(14), at(15), at(16)]);
  expect(reminderTimes(now, 9 * 60, 2)).toEqual([at(15, 9), at(16, 9)]);
});

test('yalnızca kart bekleyen günler', () => {
  const r = reviewReminders({ now, reminderMin: 20 * 60, dues: [at(16, 8)], unseenNew: 0, newLeftToday: 0 });
  expect(r[0]).toEqual(at(16));
  expect(r).toHaveLength(5); // 16–20 Aralık (vadesi geçmiş kart çalışılana kadar bekler)
});

test('yeni kart: bugün sınır dolduysa bugün yok, yarından itibaren var', () => {
  const r = reviewReminders({ now, reminderMin: 20 * 60, dues: [], unseenNew: 5, newLeftToday: 0 });
  expect(r[0]).toEqual(at(15));
  const none = reviewReminders({ now, reminderMin: 20 * 60, dues: [], unseenNew: 0, newLeftToday: 20 });
  expect(none).toEqual([]);
});

test('hafta günü ve saat', () => {
  expect(expoWeekday(1)).toBe(2); // pazartesi
  expect(expoWeekday(7)).toBe(1); // pazar
  expect(classTrigger({ weekday: 3, startMin: 9 * 60 + 30 })).toEqual({ weekday: 4, hour: 9, minute: 30 });
});
