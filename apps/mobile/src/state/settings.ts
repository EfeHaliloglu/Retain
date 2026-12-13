/**
 * Kullanıcı ayarları (README §8.10), telefonda kalıcı (`expo-sqlite/kv-store`). Faz 3.14'te
 * iskelet: titreşim ve azaltılmış hareket. Diğer ayarlar ait oldukları fazda eklenir
 * (Faz 5.11: toplantıda kart ve test üretimi).
 */
import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { setHapticsEnabled } from '@/design/haptics';
import { setForceReducedMotion } from '@/design/motion';

type Settings = {
  haptics: boolean;
  reduceMotion: boolean;
  /** Toplantı oturumlarında kart ve test üretilsin mi (README §5.8; varsayılan kapalı). */
  meetingStudy: boolean;
  setMeetingStudy: (v: boolean) => void;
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
      partialize: ({ haptics, reduceMotion, meetingStudy }) => ({ haptics, reduceMotion, meetingStudy }),
      onRehydrateStorage: () => (state) => state && apply(state),
    },
  ),
);
