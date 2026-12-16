/**
 * Kaynağı dinle çalar (Faz 7.1, S2): tekil çevrimdışı ses çalar. Aynı anda yalnızca bir kesit
 * çalar; yeni bir kesit istenince önceki durdurulup serbest bırakılır. Kesit süresi dolunca
 * (varsayılan 15 s) ya da dosya bitince kendiliğinden durur.
 */
import { createAudioPlayer } from 'expo-audio';
import { create } from 'zustand';

import type { ResolvedClip } from './clip';

export type PlayerSubscription = { remove: () => void };

export type ClipPlayer = {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => Promise<void>;
  remove?: () => void;
  release?: () => void;
  addListener?: (
    event: 'playbackStatusUpdate',
    listener: (status: { didJustFinish?: boolean }) => void,
  ) => PlayerSubscription;
};

export type AudioClipState = {
  /** Şu an çalan kesitin anahtarı (`null` = çalmıyor). */
  playingKey: string | null;
  /** Yüklenen/sarılan kesitin anahtarı. */
  busyKey: string | null;
  /** Son hata (varsa, kullanıcı yeniden dokununca temizlenir). */
  errorKey: string | null;
  playClip: (key: string, clip: ResolvedClip) => Promise<void>;
  stop: () => void;
};

export type ClipController = {
  playClip: (key: string, clip: ResolvedClip) => Promise<void>;
  stop: () => void;
  state: () => { playingKey: string | null; busyKey: string | null; errorKey: string | null };
};

export type TimerHandle = ReturnType<typeof setTimeout> | number;

export type PlayerDeps = {
  createPlayer?: (uri: string) => ClipPlayer;
  setTimer?: (fn: () => void, ms: number) => TimerHandle;
  clearTimer?: (id: TimerHandle) => void;
};

function dispose(player: ClipPlayer | null, sub: PlayerSubscription | null) {
  try {
    sub?.remove();
  } catch {
    // yoksay
  }
  if (!player) return;
  try {
    player.pause();
  } catch {
    // yoksay
  }
  try {
    if (typeof player.remove === 'function') player.remove();
    else if (typeof player.release === 'function') player.release();
  } catch {
    // yoksay
  }
}

export function createClipController(
  onChange: (patch: { playingKey: string | null; busyKey: string | null; errorKey: string | null }) => void,
  deps: PlayerDeps = {},
): ClipController {
  const createPlayer = deps.createPlayer ?? ((uri: string) => createAudioPlayer(uri) as unknown as ClipPlayer);
  const setTimer = deps.setTimer ?? setTimeout;
  const clearTimer = deps.clearTimer ?? clearTimeout;

  let current = { playingKey: null as string | null, busyKey: null as string | null, errorKey: null as string | null };
  let activePlayer: ClipPlayer | null = null;
  let activeSub: PlayerSubscription | null = null;
  let timer: TimerHandle | null = null;
  let token = 0;

  const publish = (next: typeof current) => {
    current = next;
    onChange(next);
  };

  function clearActive() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    dispose(activePlayer, activeSub);
    activePlayer = null;
    activeSub = null;
  }

  function stop() {
    token += 1;
    clearActive();
    if (current.playingKey !== null || current.busyKey !== null || current.errorKey !== null) {
      publish({ playingKey: null, busyKey: null, errorKey: null });
    }
  }

  async function playClip(key: string, clip: ResolvedClip) {
    // Aynı kesit çalıyorsa ya da hazırlanıyorsa durdur.
    if (current.playingKey === key || current.busyKey === key) {
      stop();
      return;
    }
    const myToken = ++token;
    clearActive();
    publish({ playingKey: null, busyKey: key, errorKey: null });

    let player: ClipPlayer | null = null;
    let sub: PlayerSubscription | null = null;
    try {
      player = createPlayer(clip.uri);
      if (clip.seekMs > 0) {
        await player.seekTo(clip.seekMs / 1000);
      }
      if (myToken !== token) {
        dispose(player, null);
        return;
      }
      if (typeof player.addListener === 'function') {
        sub = player.addListener('playbackStatusUpdate', (status) => {
          if (myToken === token && status.didJustFinish) stop();
        });
      }
      activePlayer = player;
      activeSub = sub;
      player.play();
      publish({ playingKey: key, busyKey: null, errorKey: null });
      timer = setTimer(() => {
        if (myToken === token) stop();
      }, clip.durationMs);
    } catch {
      dispose(player, sub);
      if (myToken === token) {
        activePlayer = null;
        activeSub = null;
        publish({ playingKey: null, busyKey: null, errorKey: key });
      }
    }
  }

  return {
    playClip,
    stop,
    state: () => current,
  };
}

let shared: ClipController | null = null;

export const useAudioClip = create<AudioClipState>((set) => {
  const controller = createClipController((patch) => set(patch));
  shared = controller;
  return {
    playingKey: null,
    busyKey: null,
    errorKey: null,
    playClip: (key, clip) => controller.playClip(key, clip),
    stop: () => controller.stop(),
  };
});

export function stopAudioClip() {
  shared?.stop();
}
