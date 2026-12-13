import { clozeCorrect, correctText, editDistance, isCorrect, normalizeAnswer, score, type QuizItem } from './answer';

const mcq: QuizItem = {
  id: 'q1',
  sessionId: 's',
  type: 'mcq',
  prompt: 'Yığın?',
  options: ['Alt', 'Üst', 'Orta', 'Rastgele'],
  correctIndex: 1,
  answerText: null,
  explanation: '',
};

test('seçmeli: şık sırası', () => {
  expect(isCorrect(mcq, '1')).toBe(true);
  expect(isCorrect(mcq, '0')).toBe(false);
  expect(correctText(mcq)).toBe('Üst');
});

test('boşluk: harf, noktalama ve Türkçe i yok sayılır', () => {
  expect(normalizeAnswer('  İvme, ') ).toBe('ivme');
  expect(clozeCorrect('Işık hızı', 'ışık  hızı.')).toBe(true);
  expect(clozeCorrect('ISI', 'ısı')).toBe(true);
  expect(clozeCorrect('ısı', 'isi')).toBe(false); // 3 harf: yazım hatası payı yok
});

test('boşluk: kısa yazım hatası ve seçenekler', () => {
  expect(editDistance('kitten', 'sitting')).toBe(3);
  expect(clozeCorrect('momentum', 'momantun')).toBe(false); // 2 fark, 8 harf → 1 izin
  expect(clozeCorrect('momentum', 'momentun')).toBe(true);
  expect(clozeCorrect('termodinamik', 'termodinamk')).toBe(true);
  expect(clozeCorrect('peek / top', 'top')).toBe(true);
  expect(clozeCorrect('peek', '')).toBe(false);
  const cloze = { ...mcq, type: 'cloze', options: null, correctIndex: null, answerText: 'peek' };
  expect(isCorrect(cloze, 'Peek')).toBe(true);
  expect(correctText(cloze)).toBe('peek');
});

test('puan ve yanlışlar', () => {
  expect(
    score([
      { itemId: 'a', chosen: '1', correct: true },
      { itemId: 'b', chosen: '0', correct: false },
    ]),
  ).toEqual({ right: 1, total: 2, wrongIds: ['b'] });
});
