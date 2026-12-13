/**
 * Bildirim planı (Faz 6.7). Saf mantık.
 *
 * - Günlük tekrar hatırlatması (S6): yerel bildirim tetiklendiği anda veritabanına bakamaz. Bu yüzden
 *   önümüzdeki günler için yalnızca o saatte gerçekten kart bekleyen günlere tek seferlik bildirim
 *   kurulur; plan uygulama açılınca, çalışma bitince ve senkrondan sonra yenilenir.
 * - Ders başlangıcı (S10): ders programındaki her saat için haftalık bildirim. Expo'da hafta günü
 *   1 = pazar; bizde 1 = pazartesi.
 */
import { studyDay } from '@/features/study/queue';

export const PLAN_DAYS = 7;

export function reminderTimes(now: Date, reminderMin: number, days = PLAN_DAYS): Date[] {
  const out: Date[] = [];
  for (let i = 0; i <= days; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    d.setHours(Math.floor(reminderMin / 60), reminderMin % 60, 0, 0);
    if (d > now && out.length < days) out.push(d);
  }
  return out;
}

/**
 * Kart bekleyen hatırlatma anları. `dues`: çalışılmış kartların vadeleri; `unseenNew`: hiç
 * görülmemiş kart sayısı; `newLeftToday`: bugün daha gösterilebilecek yeni kart.
 */
export function reviewReminders(input: {
  now: Date;
  reminderMin: number;
  dues: readonly Date[];
  unseenNew: number;
  newLeftToday: number;
}): Date[] {
  const today = studyDay(input.now);
  return reminderTimes(input.now, input.reminderMin).filter((at) => {
    if (input.dues.some((d) => d <= at)) return true;
    if (input.unseenNew === 0) return false;
    const sameDay = at >= today.start && at < today.end;
    return !sameDay || input.newLeftToday > 0;
  });
}

/** Bizim hafta günümüz (1 pazartesi … 7 pazar) → Expo (1 pazar … 7 cumartesi). */
export function expoWeekday(weekday: number): number {
  return (weekday % 7) + 1;
}

export function classTrigger(slot: { weekday: number; startMin: number }) {
  return { weekday: expoWeekday(slot.weekday), hour: Math.floor(slot.startMin / 60), minute: slot.startMin % 60 };
}
