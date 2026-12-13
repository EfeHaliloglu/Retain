/**
 * Kart yüzleri. Boşluk doldurma kartında (`type='cloze'`) ön yüz Anki sözdizimiyle gelir:
 * `{{c1::cevap}}` ya da ipuçlu `{{c1::cevap::ipucu}}`. Ön yüzde cevap "[…]" (ipucu varsa
 * "[ipucu]") olur; arka yüzde cümle cevapla dolar ve cevap vurgulanır. Diğer türler olduğu gibi.
 */
export type Span = { text: string; answer: boolean };
export type Faces = { front: Span[]; back: Span[] };

const CLOZE = /\{\{c\d+::(.*?)(?:::(.*?))?\}\}/g;

export function hasCloze(text: string): boolean {
  return /\{\{c\d+::/.test(text);
}

function split(text: string, fill: (answer: string, hint: string | undefined) => Span): Span[] {
  const out: Span[] = [];
  let last = 0;
  for (const m of text.matchAll(CLOZE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), answer: false });
    out.push(fill(m[1], m[2]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), answer: false });
  return out;
}

export function cardFaces(card: { type: string; front: string; back: string }): Faces {
  if (card.type !== 'cloze' || !hasCloze(card.front)) {
    return { front: [{ text: card.front, answer: false }], back: [{ text: card.back, answer: false }] };
  }
  return {
    front: split(card.front, (_a, hint) => ({ text: `[${hint ?? '…'}]`, answer: true })),
    back: split(card.front, (answer) => ({ text: answer, answer: true })),
  };
}

export function plain(spans: readonly Span[]): string {
  return spans.map((s) => s.text).join('');
}
