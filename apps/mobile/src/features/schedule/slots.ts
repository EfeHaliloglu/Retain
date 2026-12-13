/**
 * Ders programı (S10, Faz 5.13): haftalık ders saatleri yalnızca telefonda (`schedule_slots`).
 * Yeni oturum ekranları o saatin dersini kendiliğinden seçer. Hafta günü 1 = Pazartesi … 7 = Pazar;
 * saatler gece yarısından beri dakika.
 */
export type Slot = { id: string; courseId: string; weekday: number; startMin: number; endMin: number };

/** Ders başlamadan bu kadar dakika önce de o ders seçili gelir (sınıfa erken girilir). */
export const LEAD_MIN = 15;

export function weekdayOf(d: Date): number {
  return ((d.getDay() + 6) % 7) + 1;
}

export function minuteOf(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** "9", "930", "09:30", "9.30" → dakika; geçersizse `null`. */
export function parseHm(input: string): number | null {
  const s = input.trim();
  let h: number;
  let m: number;
  const sep = /^(\d{1,2})[:.](\d{2})$/.exec(s);
  if (sep) {
    h = Number(sep[1]);
    m = Number(sep[2]);
  } else if (/^\d{1,4}$/.test(s)) {
    if (s.length <= 2) {
      h = Number(s);
      m = 0;
    } else {
      h = Number(s.slice(0, s.length - 2));
      m = Number(s.slice(-2));
    }
  } else {
    return null;
  }
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

export function formatHm(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Şu an süren dersin kimliği; yoksa `LEAD_MIN` içinde başlayacak olanınki. Süren ders, birazdan
 * başlayacak olana üstün gelir (teneffüse kadar önceki ders sürüyor sayılır).
 */
export function courseAt(slots: readonly Slot[], now: Date): string | null {
  const day = weekdayOf(now);
  const min = minuteOf(now);
  let running: Slot | null = null;
  let upcoming: Slot | null = null;
  for (const s of slots) {
    if (s.weekday !== day || min >= s.endMin || min < s.startMin - LEAD_MIN) continue;
    if (s.startMin <= min) {
      if (!running || s.startMin > running.startMin) running = s;
    } else if (!upcoming || s.startMin < upcoming.startMin) {
      upcoming = s;
    }
  }
  return (running ?? upcoming)?.courseId ?? null;
}

export type SlotProblem = 'end_before_start' | 'overlap';

/** Yeni ya da düzenlenen saat geçerli mi? Aynı gündeki başka bir saatle çakışmamalı. */
export function checkSlot(
  slot: Pick<Slot, 'weekday' | 'startMin' | 'endMin'> & { id?: string },
  others: readonly Slot[],
): SlotProblem | null {
  if (slot.endMin <= slot.startMin) return 'end_before_start';
  const clash = others.some(
    (o) => o.id !== slot.id && o.weekday === slot.weekday && o.startMin < slot.endMin && slot.startMin < o.endMin,
  );
  return clash ? 'overlap' : null;
}

/** Programdaki sıra: gün, sonra başlangıç saati. */
export function sortSlots<T extends Slot>(slots: readonly T[]): T[] {
  return [...slots].sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
}
