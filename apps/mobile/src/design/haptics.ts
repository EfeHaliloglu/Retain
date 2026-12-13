/**
 * Dokunsal geri bildirim (README §7.7). Ekranlar `haptic('bookmark')` der; hangi titreşimin
 * çalacağı yalnızca burada. Ayarlardan kapatılabilir (`setHapticsEnabled`, Faz 3.14 ayar deposu).
 */
import * as Haptics from 'expo-haptics';

export type HapticEvent = 'recordToggle' | 'bookmark' | 'cardFlip' | 'correct' | 'wrong' | 'error';

type Play = () => Promise<void>;

export const hapticMap: Record<HapticEvent, Play> = {
  recordToggle: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  bookmark: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid),
  cardFlip: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  correct: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  wrong: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
};

let enabled = true;

export function setHapticsEnabled(value: boolean): void {
  enabled = value;
}

export function hapticsEnabled(): boolean {
  return enabled;
}

/** Titreşim çalamazsa (motor yok, izin yok) sessizce geçer; arayüzü hiç bekletmez. */
export function haptic(event: HapticEvent): void {
  if (!enabled) return;
  hapticMap[event]().catch(() => undefined);
}
