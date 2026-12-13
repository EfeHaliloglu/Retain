import { getScheduler, intervalParts, newCard, previewDue, retrievability, review, reviveCard, State, toJson } from './fsrs';

const now = new Date('2026-12-14T09:00:00Z');
const mins = (d: Date, from = now) => Math.round((d.getTime() - from.getTime()) / 60_000);

test('yeni kartta öğrenme adımları: Tekrar 1 dk, Zor 6 dk, İyi 10 dk, Kolay günler', () => {
  const s = getScheduler();
  const p = previewDue(s, newCard(s, 'k1', now), now);
  expect(mins(p[1])).toBe(1);
  expect(mins(p[2])).toBe(6);
  expect(mins(p[3])).toBe(10);
  expect(mins(p[4])).toBeGreaterThan(24 * 60);
});

test('iki kez İyi: öğrenmeden tekrara geçer; JSON gidiş-dönüşü durumu korur', () => {
  const s = getScheduler();
  let c = newCard(s, 'k1', now);
  c = review(s, c, 3, now).card;
  expect(c.state).toBe(State.Learning);
  const back = reviveCard(toJson(c));
  expect(back.dueAt).toBeInstanceOf(Date);
  const t2 = back.dueAt as unknown as Date;
  const r = review(s, back, 3, t2);
  expect(r.card.state).toBe(State.Review);
  expect(r.card.reps).toBe(2);
  // revlog derecelendirmeden önceki durumu tutar
  expect(r.revlog.state).toBe(State.Learning);
  expect(r.revlog.rating).toBe(3);
  expect(mins(r.card.dueAt as unknown as Date, t2)).toBeGreaterThan(24 * 60);
});

test('aynı kart, aynı geçmiş: aynı vade (bulanıklık tohumlu)', () => {
  const s = getScheduler();
  const run = () => {
    let c = newCard(s, 'k9', now);
    c = review(s, c, 3, now).card;
    return review(s, c, 3, new Date('2026-12-14T09:10:00Z')).card.dueAt as unknown as Date;
  };
  expect(run().getTime()).toBe(run().getTime());
});

test('Tekrar: tekrar kartı yeniden öğrenmeye düşer, unutma sayılır', () => {
  const s = getScheduler();
  let c = newCard(s, 'k2', now);
  c = review(s, c, 4, now).card; // Kolay → doğrudan tekrar
  const later = c.dueAt as unknown as Date;
  const r = review(s, c, 1, later);
  expect(r.card.state).toBe(State.Relearning);
  expect(r.card.lapses).toBe(1);
});

test('hedef oran yükselince aralık kısalır; sınırlar uygulanır', () => {
  const at = (ret: number) => {
    const s = getScheduler(ret);
    const c = review(s, newCard(s, 'k3', now), 4, now).card;
    return previewDue(s, c, c.dueAt as unknown as Date)[3].getTime();
  };
  expect(at(0.95)).toBeLessThan(at(0.85));
  expect(getScheduler(0.99)).toBe(getScheduler(0.95));
});

test('hatırlanma olasılığı zamanla düşer', () => {
  const s = getScheduler();
  const c = review(s, newCard(s, 'k4', now), 4, now).card;
  expect(retrievability(s, newCard(s, 'k5', now), now)).toBeNull();
  const soon = retrievability(s, c, new Date('2026-12-15T09:00:00Z'))!;
  const late = retrievability(s, c, new Date('2027-03-14T09:00:00Z'))!;
  expect(soon).toBeGreaterThan(late);
  expect(soon).toBeLessThanOrEqual(1);
});

test('aralık metni birimleri', () => {
  expect(intervalParts(60_000)).toEqual({ n: 1, unit: 'min' });
  expect(intervalParts(10 * 60_000)).toEqual({ n: 10, unit: 'min' });
  expect(intervalParts(5 * 3600_000)).toEqual({ n: 5, unit: 'hour' });
  expect(intervalParts(4 * 86400_000)).toEqual({ n: 4, unit: 'day' });
  expect(intervalParts(60 * 86400_000)).toEqual({ n: 2, unit: 'month' });
  expect(intervalParts(548 * 86400_000)).toEqual({ n: 1.5, unit: 'year' });
});
