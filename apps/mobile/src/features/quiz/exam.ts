/**
 * Karma sınav seçimi (S5, Faz 7.5): seçilen oturumların sorularından `count` soru.
 *
 * - Her seçili oturum temsil edilir: oturumlar sırayla birer soru verir (round-robin).
 * - Oturum içinde öncelik: son cevabı yanlış olan, hiç cevaplanmamış, son cevabı doğru olan;
 *   aynı öncelikte rastgele.
 * - Sonuç karıştırılır; aynı oturumun soruları art arda gelmez gibi bir garanti verilmez.
 *
 * Yapay zekâ çağrılmaz: sorular işleme hattında üretilip doğrulanmış olanlardır (internetsiz).
 */
export type ExamCandidate = { id: string; sessionId: string };
/** Soru kimliği → son cevap doğru muydu. Kayıt yoksa hiç cevaplanmamış. */
export type LastResults = ReadonlyMap<string, boolean>;

export const EXAM_COUNTS = [10, 15, 20, 30] as const;
export const EXAM_DEFAULT = 15;

function shuffle<T>(list: T[], rand: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function rank(id: string, last: LastResults): number {
  const r = last.get(id);
  return r === false ? 0 : r === undefined ? 1 : 2;
}

export function pickExam<T extends ExamCandidate>(
  items: readonly T[],
  last: LastResults,
  count: number,
  rand: () => number = Math.random,
): T[] {
  const bySession = new Map<string, T[]>();
  for (const item of items) {
    const list = bySession.get(item.sessionId) ?? [];
    list.push(item);
    bySession.set(item.sessionId, list);
  }
  const queues = shuffle([...bySession.values()], rand).map((list) =>
    shuffle([...list], rand).sort((a, b) => rank(a.id, last) - rank(b.id, last)),
  );
  const out: T[] = [];
  while (out.length < count && queues.some((q) => q.length)) {
    for (const q of queues) {
      const next = q.shift();
      if (next) out.push(next);
      if (out.length >= count) break;
    }
  }
  return shuffle(out, rand);
}
