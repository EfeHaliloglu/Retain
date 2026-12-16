/**
 * Mini test cevap denetimi (Faz 6.4, README §8.8). Saf mantık.
 *
 * - Çoktan seçmeli ve doğru/yanlış: seçilen şıkkın sırası `correct_index` ile karşılaştırılır.
 * - Boşluk doldurma: büyük/küçük harf, Türkçe i'ler, noktalama ve fazla boşluk yok sayılır; kısa
 *   bir yazım hatası kabul edilir (5+ harfte 1, 10+ harfte 2 harf). Cevapta "/" ile ayrılmış
 *   seçenekler varsa herhangi biri doğrudur.
 */
import { foldTr } from '@/lib/case';

export type QuizItem = {
  id: string;
  sessionId: string;
  type: string;
  prompt: string;
  options: string[] | null;
  correctIndex: number | null;
  answerText: string | null;
  explanation: string;
  sourceIds?: string[];
};

export function normalizeAnswer(text: string): string {
  return foldTr(text)
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function typoAllowance(len: number): number {
  if (len >= 10) return 2;
  if (len >= 5) return 1;
  return 0;
}

export function clozeCorrect(expected: string, given: string): boolean {
  const g = normalizeAnswer(given);
  if (!g) return false;
  return expected
    .split('/')
    .map(normalizeAnswer)
    .filter(Boolean)
    .some((e) => e === g || editDistance(e, g) <= typoAllowance(e.length));
}

/** Seçmeli soruda şık sırası (string olarak saklanır), boşlukta yazılan metin. */
export function isCorrect(item: QuizItem, chosen: string): boolean {
  if (item.type === 'cloze') return clozeCorrect(item.answerText ?? '', chosen);
  return item.correctIndex !== null && Number(chosen) === item.correctIndex;
}

/** Sonuç ekranı için doğru cevabın metni. */
export function correctText(item: QuizItem): string {
  if (item.type === 'cloze') return item.answerText ?? '';
  return item.options?.[item.correctIndex ?? -1] ?? '';
}

export type Answer = { itemId: string; chosen: string; correct: boolean };

export function score(answers: readonly Answer[]) {
  const right = answers.filter((a) => a.correct).length;
  return { right, total: answers.length, wrongIds: answers.filter((a) => !a.correct).map((a) => a.itemId) };
}
