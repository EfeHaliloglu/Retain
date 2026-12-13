/**
 * Günlük tekrar kuyruğu (Faz 6.2, README §6.6). Saf mantık; veritabanından bağımsız.
 *
 * - Bütün derslerden vadesi gelen kartlar: öğrenmedekiler vade anında, tekrardakiler gün içinde.
 * - Gün sabah 04:00'te döner: gece yarısından sonra çalışan öğrencinin "bugünü" bitmemiştir.
 * - Günlük yeni kart sınırı (varsayılan 20); testteki yanlıştan gelen kart (`origin='mistake'`)
 *   sınıra takılmaz, ilk gün mutlaka gösterilir ve yeni kartların başına geçer.
 * - Yalnızca `active` ve `needs_review` kartlar; çöp kutusundaki tekrar durumu (`deletedAt`) dışarıda.
 */
import { State } from './fsrs';

export const DAY_START_HOUR = 4;
export const NEW_PER_DAY_DEFAULT = 20;
/** Başka kart kalmayınca öğrenmedeki kart bu kadar erken gösterilebilir (Anki'deki gibi). */
export const LEARN_AHEAD_MS = 20 * 60_000;

export type QueueCard = {
  id: string;
  status: string;
  origin: string;
  /** Yeni kartların sırası: önce eski oturum, oturum içinde üretim sırası. */
  order: number;
};

export type CardStateRow = { cardId: string; due: Date; state: number; deletedAt: Date | null };

export type Kind = 'new' | 'learning' | 'review';
export type Entry = { cardId: string; kind: Kind; due: Date };

/** `now`'ın içinde olduğu çalışma gününün başlangıcı ve sonu (yerel saat, 04:00). */
export function studyDay(now: Date): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(DAY_START_HOUR, 0, 0, 0);
  if (now < start) start.setDate(start.getDate() - 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

const STUDYABLE = new Set(['active', 'needs_review']);

export function buildQueue(input: {
  cards: readonly QueueCard[];
  states: readonly CardStateRow[];
  now: Date;
  newLimit: number;
  /** Bugün ilk kez görülen kart sayısı (review_logs.state = 0). */
  newSeenToday: number;
}): Entry[] {
  const { end } = studyDay(input.now);
  const byId = new Map(input.states.map((s) => [s.cardId, s]));
  const due: Entry[] = [];
  const mistakes: QueueCard[] = [];
  const fresh: QueueCard[] = [];
  for (const c of input.cards) {
    if (!STUDYABLE.has(c.status)) continue;
    const st = byId.get(c.id);
    if (st?.deletedAt) continue;
    if (!st || st.state === State.New) {
      (c.origin === 'mistake' ? mistakes : fresh).push(c);
      continue;
    }
    if (st.due >= end) continue;
    const learning = st.state === State.Learning || st.state === State.Relearning;
    due.push({ cardId: c.id, kind: learning ? 'learning' : 'review', due: st.due });
  }
  due.sort((a, b) => a.due.getTime() - b.due.getTime());
  const byOrder = (a: QueueCard, b: QueueCard) => a.order - b.order;
  const room = Math.max(0, input.newLimit - input.newSeenToday);
  const news = [...mistakes.sort(byOrder), ...fresh.sort(byOrder).slice(0, Math.max(0, room - mistakes.length))];
  return [
    ...due,
    ...news.map((c) => ({ cardId: c.id, kind: 'new' as const, due: input.now })),
  ];
}

/**
 * Çalışma oturumu: sıradaki kartı seçer, derecelendirilen kartı yeni vadesine göre yeniden
 * yerleştirir (öğrenme adımı gün içindeyse kart oturumda tekrar görünür).
 */
export class StudyQueue {
  private entries: Entry[];
  readonly reviewed: { cardId: string; grade: number }[] = [];

  constructor(entries: readonly Entry[]) {
    this.entries = [...entries];
  }

  /** Şu an gösterilecek kart; yoksa `null`. Başka kart kalmadıysa yakın öğrenme kartı erken gelir. */
  next(now: Date): Entry | null {
    const ready = this.entries.find((e) => e.kind !== 'new' && e.due <= now);
    if (ready) return ready;
    const fresh = this.entries.find((e) => e.kind === 'new');
    if (fresh) return fresh;
    const soon = this.entries
      .filter((e) => e.due.getTime() - now.getTime() <= LEARN_AHEAD_MS)
      .sort((a, b) => a.due.getTime() - b.due.getTime())[0];
    return soon ?? null;
  }

  /** Derecelendirildi: kart çıkar; yeni vadesi çalışma günü içinde ve öğrenmedeyse geri girer. */
  answered(cardId: string, grade: number, nextDue: Date, nextState: number, now: Date) {
    this.entries = this.entries.filter((e) => e.cardId !== cardId);
    this.reviewed.push({ cardId, grade });
    const learning = nextState === State.Learning || nextState === State.Relearning;
    if (learning && nextDue < studyDay(now).end) {
      this.entries.push({ cardId, kind: 'learning', due: nextDue });
      this.entries.sort((a, b) => (a.kind === 'new' ? 1 : 0) - (b.kind === 'new' ? 1 : 0) || a.due.getTime() - b.due.getTime());
    }
  }

  /** Bugün kalan (şimdi ya da daha sonra gösterilecek) kart sayısı. */
  get remaining(): number {
    return this.entries.length;
  }

  /** Gün içinde ama 20 dakikadan sonra vadesi gelecek öğrenme kartları ("daha sonra"). */
  later(now: Date): number {
    return this.entries.filter((e) => e.due.getTime() - now.getTime() > LEARN_AHEAD_MS).length;
  }
}

/** Bitiş ekranı: çalışılan kart sayısı ve "Tekrar" dışındaki cevapların oranı. */
export function summary(reviewed: readonly { cardId: string; grade: number }[]) {
  const cards = new Set(reviewed.map((r) => r.cardId)).size;
  const good = reviewed.filter((r) => r.grade >= 2).length;
  return { cards, answers: reviewed.length, recall: reviewed.length ? good / reviewed.length : null };
}
