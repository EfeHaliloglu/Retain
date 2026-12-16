import type { ResolvedClip } from './clip';
import { createClipController, type ClipPlayer } from './player';

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn() }));

type FakePlayer = ClipPlayer & {
  uri: string;
  played: number;
  paused: number;
  removed: number;
  soughtTo: number[];
  emitFinish: () => void;
};

function makePlayer(uri: string, seekImpl?: () => Promise<void>): FakePlayer {
  let listener: ((s: { didJustFinish?: boolean }) => void) | null = null;
  const p: FakePlayer = {
    uri,
    played: 0,
    paused: 0,
    removed: 0,
    soughtTo: [],
    play() {
      p.played += 1;
    },
    pause() {
      p.paused += 1;
    },
    async seekTo(sec: number) {
      p.soughtTo.push(sec);
      if (seekImpl) await seekImpl();
    },
    remove() {
      p.removed += 1;
    },
    addListener(_event, cb) {
      listener = cb;
      return {
        remove() {
          listener = null;
        },
      };
    },
    emitFinish() {
      listener?.({ didJustFinish: true });
    },
  };
  return p;
}

const CLIP_A: ResolvedClip = { uri: 'file:///a.m4a', seekMs: 12_000, durationMs: 15_000, sessionStartMs: 12_000 };
const CLIP_B: ResolvedClip = { uri: 'file:///b.m4a', seekMs: 0, durationMs: 15_000, sessionStartMs: 0 };

describe('createClipController', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sarıp çalar ve 15 saniye sonra kendiliğinden durdurur', async () => {
    const players: FakePlayer[] = [];
    const ctrl = createClipController(() => undefined, {
      createPlayer: (uri) => {
        const p = makePlayer(uri);
        players.push(p);
        return p;
      },
    });

    await ctrl.playClip('k1', CLIP_A);
    expect(players).toHaveLength(1);
    expect(players[0].soughtTo).toEqual([12]);
    expect(players[0].played).toBe(1);
    expect(ctrl.state().playingKey).toBe('k1');

    jest.advanceTimersByTime(15_000);
    expect(ctrl.state().playingKey).toBeNull();
    expect(players[0].paused).toBe(1);
    expect(players[0].removed).toBe(1);
  });

  it('aynı anahtara yeniden dokunulunca durdurur', async () => {
    const players: FakePlayer[] = [];
    const ctrl = createClipController(() => undefined, {
      createPlayer: (uri) => {
        const p = makePlayer(uri);
        players.push(p);
        return p;
      },
    });

    await ctrl.playClip('k1', CLIP_A);
    await ctrl.playClip('k1', CLIP_A);
    expect(ctrl.state().playingKey).toBeNull();
    expect(players[0].removed).toBe(1);
  });

  it('başka bir kesit çalınınca öncekini kapatır', async () => {
    const players: FakePlayer[] = [];
    const ctrl = createClipController(() => undefined, {
      createPlayer: (uri) => {
        const p = makePlayer(uri);
        players.push(p);
        return p;
      },
    });

    await ctrl.playClip('k1', CLIP_A);
    await ctrl.playClip('k2', CLIP_B);
    expect(players[0].removed).toBe(1);
    expect(players[1].played).toBe(1);
    expect(ctrl.state().playingKey).toBe('k2');
  });

  it('dosya erken biterse (didJustFinish) durumu sıfırlar', async () => {
    const players: FakePlayer[] = [];
    const ctrl = createClipController(() => undefined, {
      createPlayer: (uri) => {
        const p = makePlayer(uri);
        players.push(p);
        return p;
      },
    });

    await ctrl.playClip('k1', CLIP_B);
    players[0].emitFinish();
    expect(ctrl.state().playingKey).toBeNull();
    expect(players[0].removed).toBe(1);
  });

  it('hata olursa errorKey işaretler ve çaları temizler', async () => {
    const ctrl = createClipController(() => undefined, {
      createPlayer: (uri) => makePlayer(uri, () => Promise.reject(new Error('decode'))),
    });

    await ctrl.playClip('k1', CLIP_A);
    expect(ctrl.state().playingKey).toBeNull();
    expect(ctrl.state().errorKey).toBe('k1');
  });
});
