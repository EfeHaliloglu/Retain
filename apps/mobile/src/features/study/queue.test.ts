import { buildQueue, StudyQueue, studyDay, summary, type QueueCard } from './queue';

const now = new Date(2026, 11, 14, 20, 0); // yerel 20:00
const card = (id: string, order: number, extra: Partial<QueueCard> = {}): QueueCard => ({
  id,
  status: 'active',
  origin: 'ai',
  order,
  ...extra,
});
const at = (h: number, m = 0, d = 14) => new Date(2026, 11, d, h, m);

test('çalışma günü 04:00 ile döner', () => {
  expect(studyDay(now).start).toEqual(at(4));
  expect(studyDay(now).end).toEqual(at(4, 0, 15));
  expect(studyDay(at(2, 30, 15)).start).toEqual(at(4));
});

test('vadesi gelenler önce, sonra yeni kartlar; sınır ve yanlış kartları', () => {
  const q = buildQueue({
    cards: [
      card('n2', 2),
      card('n1', 1),
      card('n3', 3),
      card('m1', 9, { origin: 'mistake' }),
      card('r1', 0),
      card('r2', 0),
      card('l1', 0),
      card('future', 0),
      card('draft', 0, { status: 'draft' }),
      card('gone', 0),
    ],
    states: [
      { cardId: 'r1', due: at(10), state: 2, deletedAt: null },
      { cardId: 'r2', due: at(2, 0, 15), state: 2, deletedAt: null }, // gece 02:00: hâlâ bugün
      { cardId: 'l1', due: at(19, 50), state: 1, deletedAt: null },
      { cardId: 'future', due: at(5, 0, 15), state: 2, deletedAt: null },
      { cardId: 'gone', due: at(10), state: 2, deletedAt: at(9) },
    ],
    now,
    newLimit: 3,
    newSeenToday: 1,
  });
  expect(q.map((e) => e.cardId)).toEqual(['r1', 'l1', 'r2', 'm1', 'n1']);
  expect(q.find((e) => e.cardId === 'l1')!.kind).toBe('learning');
});

test('sınır dolsa da yanlış kartı gösterilir', () => {
  const q = buildQueue({
    cards: [card('n1', 1), card('m1', 2, { origin: 'mistake' })],
    states: [],
    now,
    newLimit: 20,
    newSeenToday: 20,
  });
  expect(q.map((e) => e.cardId)).toEqual(['m1']);
});

test('oturum: öğrenme adımı gün içindeyse kart geri gelir, erken gösterim', () => {
  const s = new StudyQueue([
    { cardId: 'a', kind: 'new', due: now },
    { cardId: 'b', kind: 'new', due: now },
  ]);
  expect(s.next(now)!.cardId).toBe('a');
  s.answered('a', 3, new Date(now.getTime() + 10 * 60_000), 1, now);
  expect(s.next(now)!.cardId).toBe('b'); // a henüz vadesinde değil, yeni kart sırada
  s.answered('b', 4, at(10, 0, 18), 2, now); // b tekrar durumuna geçti: oturumdan çıkar
  expect(s.remaining).toBe(1);
  expect(s.next(now)!.cardId).toBe('a'); // başka kart yok: 10 dk sonraki kart erken gelir
  s.answered('a', 3, at(10, 0, 20), 2, now);
  expect(s.next(now)).toBeNull();
  expect(summary(s.reviewed)).toEqual({ cards: 2, answers: 3, recall: 1 });
});

test('uzak öğrenme kartı "daha sonra" sayılır', () => {
  const s = new StudyQueue([{ cardId: 'a', kind: 'learning', due: at(21) }]);
  expect(s.next(now)).toBeNull();
  expect(s.later(now)).toBe(1);
});

test('Tekrar oranı düşürür', () => {
  expect(summary([{ cardId: 'a', grade: 1 }, { cardId: 'a', grade: 3 }]).recall).toBe(0.5);
  expect(summary([]).recall).toBeNull();
});
