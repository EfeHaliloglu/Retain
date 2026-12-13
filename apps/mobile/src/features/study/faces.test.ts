import { cardFaces, plain } from './faces';

test('boşluk doldurma: ön yüzde boşluk, arka yüzde vurgulu cevap', () => {
  const f = cardFaces({ type: 'cloze', front: 'Kütlenin birimi {{c1::kilogram}}dır.', back: 'kilogram' });
  expect(plain(f.front)).toBe('Kütlenin birimi […]dır.');
  expect(plain(f.back)).toBe('Kütlenin birimi kilogramdır.');
  expect(f.back.filter((s) => s.answer).map((s) => s.text)).toEqual(['kilogram']);
});

test('ipucu ve birden çok boşluk', () => {
  const f = cardFaces({ type: 'cloze', front: '{{c1::F::kuvvet}} = m·{{c2::a}}', back: '' });
  expect(plain(f.front)).toBe('[kuvvet] = m·[…]');
  expect(plain(f.back)).toBe('F = m·a');
});

test('düz kart ve sözdizimsiz boşluk kartı olduğu gibi', () => {
  expect(plain(cardFaces({ type: 'basic', front: 'a {{c1::b}}', back: 'c' }).front)).toBe('a {{c1::b}}');
  const odd = cardFaces({ type: 'cloze', front: 'Soru', back: 'Cevap' });
  expect([plain(odd.front), plain(odd.back)]).toEqual(['Soru', 'Cevap']);
});
