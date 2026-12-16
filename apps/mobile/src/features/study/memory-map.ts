/**
 * Hafıza haritası (Faz 7.12, README §8.7): dersin kartlarını FSRS hatırlanma olasılığına
 * (retrievability) göre zeminde noktalar olarak yerleştirir.
 *
 * Kodlama (dataviz ilkeleri):
 * - X ekseni zaman (solda eski oturumlar, sağda yeni oturumlar); nokta sırası deterministik.
 * - Opaklık = bugünkü hatırlanma olasılığı (`R ∈ [0, 1]`).
 * - `R < 0.7` olan kartlar "soluyor" (`fading`, `lamp` tonu); yeni/çalışılmamış kartlar boş halka.
 * - Bir bölgeye dokunmak o çevredeki en zayıf kartlarla (en çok 10) kısa tekrar başlatır.
 */

export const FADING_THRESHOLD = 0.7;
export const REGION_MAX_CARDS = 10;

export type MemoryCard = {
  id: string;
  sessionId: string;
  sessionAt: number;
  /** FSRS retrievability [0, 1]; henüz çalışılmamış kartlarda `null`. */
  retrievability: number | null;
};

export type MemoryDot = MemoryCard & {
  x: number;
  y: number;
  r: number;
  opacity: number;
  kind: 'fresh' | 'fading' | 'unseen';
};

export type MemorySummary = {
  total: number;
  reviewed: number;
  fading: number;
  unseen: number;
};

/** Kartın hatırlanma olasılığından nokta opaklığına [0.18, 1.0] doğrusal eşleme. */
export function dotOpacity(r: number | null): number {
  if (r === null) return 0.35;
  const clamped = Math.max(0, Math.min(1, r));
  return 0.18 + clamped * 0.82;
}

export function classifyCard(r: number | null): MemoryDot['kind'] {
  if (r === null) return 'unseen';
  return r < FADING_THRESHOLD ? 'fading' : 'fresh';
}

export function summarizeMemoryMap(cards: readonly MemoryCard[]): MemorySummary {
  let reviewed = 0;
  let fading = 0;
  let unseen = 0;
  for (const c of cards) {
    if (c.retrievability === null) {
      unseen += 1;
    } else {
      reviewed += 1;
      if (c.retrievability < FADING_THRESHOLD) fading += 1;
    }
  }
  return { total: cards.length, reviewed, fading, unseen };
}

/**
 * Kartları kronolojik (soldan sağa) düzenli bir ızgaraya yerleştirir.
 * Çakışma olmaz; tuval genişliğine göre sütun ve nokta yarıçapı uyarlanır.
 */
export function layoutMemoryMap(
  cards: readonly MemoryCard[],
  width: number,
  height: number,
  padding = 14,
): MemoryDot[] {
  if (!cards.length || width <= padding * 2 || height <= padding * 2) return [];

  const ordered = [...cards].sort((a, b) => a.sessionAt - b.sessionAt || a.id.localeCompare(b.id));
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;
  const aspect = innerW / innerH;
  const cols = Math.max(1, Math.ceil(Math.sqrt(ordered.length * aspect)));
  const rows = Math.max(1, Math.ceil(ordered.length / cols));

  const cellW = innerW / cols;
  const cellH = innerH / rows;
  const r = Math.max(3, Math.min(7, Math.min(cellW, cellH) * 0.32));

  return ordered.map((c, idx) => {
    const col = Math.floor(idx / rows);
    const row = idx % rows;
    const x = padding + (col + 0.5) * cellW;
    const y = padding + (row + 0.5) * cellH;
    return {
      ...c,
      x,
      y,
      r,
      opacity: dotOpacity(c.retrievability),
      kind: classifyCard(c.retrievability),
    };
  });
}

/** Zayıftan güçlüye sıralama: solanlar en önde, sonra yeniler, sonra tazeler. */
function weaknessRank(c: MemoryCard): number {
  if (c.retrievability === null) return 0.72;
  return c.retrievability;
}

/**
 * Dokunulan `(tapX, tapY)` çevresindeki kartları seçer (en zayıflar önce, en çok `maxCards`).
 * Yarıçap içinde nokta yoksa en yakın noktalardan seçer.
 */
export function pickRegionCards(
  dots: readonly MemoryDot[],
  tapX: number,
  tapY: number,
  radius: number,
  maxCards = REGION_MAX_CARDS,
): string[] {
  if (!dots.length || maxCards <= 0) return [];
  const r2 = radius * radius;
  const withDist = dots.map((d) => ({
    dot: d,
    d2: (d.x - tapX) ** 2 + (d.y - tapY) ** 2,
  }));
  const inside = withDist.filter((x) => x.d2 <= r2);
  const pool = inside.length > 0 ? inside : withDist.sort((a, b) => a.d2 - b.d2).slice(0, maxCards);
  return pool
    .sort((a, b) => weaknessRank(a.dot) - weaknessRank(b.dot) || a.d2 - b.d2)
    .slice(0, maxCards)
    .map((x) => x.dot.id);
}

/** Erişilebilirlik / hızlı eylem için dersteki en soluk kartları seçer. */
export function pickFadingCards(cards: readonly MemoryCard[], maxCards = REGION_MAX_CARDS): string[] {
  return [...cards]
    .filter((c) => c.retrievability !== null && c.retrievability < FADING_THRESHOLD)
    .sort((a, b) => (a.retrievability ?? 1) - (b.retrievability ?? 1))
    .slice(0, maxCards)
    .map((c) => c.id);
}
