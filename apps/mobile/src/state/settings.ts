/**
 * Kullanıcı ayarları (README §8.10), telefonda kalıcı (`expo-sqlite/kv-store`). Faz 3.14'te
 * iskelet: titreşim ve azaltılmış hareket. Diğer ayarlar ait oldukları fazda eklenir
 * (Faz 5.11: toplantıda kart ve test üretimi; Faz 6: çalışma ve bildirimler).
 */
import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { setHapticsEnabled } from '@/design/haptics';
import { setForceReducedMotion } from '@/design/motion';
import type { CardLangMode } from '@/features/upload/enqueue';

type Settings = {
  haptics: boolean;
  reduceMotion: boolean;
  /** Toplantı oturumlarında kart ve test üretilsin mi (README §5.8; varsayılan kapalı). */
  meetingStudy: boolean;
  setMeetingStudy: (v: boolean) => void;
  /** Yeni oturumların kart ve test dili (README §5.10, S8); oturumla sunucuya gider. */
  cardLangMode: CardLangMode;
  setCardLangMode: (v: CardLangMode) => void;
  /** FSRS hedef hatırlama oranı (README §6.6; 0,85–0,95). */
  retention: number;
  setRetention: (v: number) => void;
  /** Günlük yeni kart sınırı (varsayılan 20). */
  newPerDay: number;
  setNewPerDay: (v: number) => void;
  /** Günlük tekrar hatırlatması (S6) ve saati (gece yarısından dakika). */
  reviewReminder: boolean;
  reminderMin: number;
  setReviewReminder: (on: boolean, min?: number) => void;
  /** Ders başlarken "Kaydı başlat?" bildirimi (S10). */
  classReminder: boolean;
  setClassReminder: (v: boolean) => void;
  setHaptics: (v: boolean) => void;
  setReduceMotion: (v: boolean) => void;
};

function apply(s: Pick<Settings, 'haptics' | 'reduceMotion'>) {
  setHapticsEnabled(s.haptics);
  setForceReducedMotion(s.reduceMotion);
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      haptics: true,
      reduceMotion: false,
      meetingStudy: false,
      setMeetingStudy: (meetingStudy) => set({ meetingStudy }),
      cardLangMode: 'same',
      setCardLangMode: (cardLangMode) => set({ cardLangMode }),
      retention: 0.9,
      setRetention: (retention) => set({ retention }),
      newPerDay: 20,
      setNewPerDay: (newPerDay) => set({ newPerDay }),
      reviewReminder: false,
      reminderMin: 20 * 60,
      setReviewReminder: (reviewReminder, min) =>
        set((st) => ({ reviewReminder, reminderMin: min ?? st.reminderMin })),
      classReminder: false,
      setClassReminder: (classReminder) => set({ classReminder }),
      setHaptics: (haptics) => {
        setHapticsEnabled(haptics);
        set({ haptics });
      },
      setReduceMotion: (reduceMotion) => {
        setForceReducedMotion(reduceMotion);
        set({ reduceMotion });
      },
    }),
    {
      name: 'retain.settings',
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({
        haptics,
        reduceMotion,
        meetingStudy,
        cardLangMode,
        retention,
        newPerDay,
        reviewReminder,
        reminderMin,
        classReminder,
      }) => ({
        haptics,
        reduceMotion,
        meetingStudy,
        cardLangMode,
        retention,
        newPerDay,
        reviewReminder,
        reminderMin,
        classReminder,
      }),
      onRehydrateStorage: () => (state) => state && apply(state),
    },
  ),
);
