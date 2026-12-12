/**
 * Faz 0 kayıt keşfi motoru (Milestones 0.7–0.9, README §6.3).
 *
 * İki stratejiyi gerçek telefonda karşılaştırır:
 *
 * - `stream` (akış): Tek bir MediaRecorder, kayıt boyunca hiç durmadan tek bir ADTS (`.aac`)
 *   dosyasına yazar. Her `chunkMs`'de dosyanın tamamlanmış çerçeveleri ayrı bir parça dosyasına
 *   kopyalanır. Segment arası boşluk yapısal olarak sıfırdır; foreground service hiç yeniden
 *   başlatılmaz (Android 14'te arka planda mikrofon servisi başlatma kısıtına takılmaz).
 *
 * - `rotate` (döndürme): README'deki ilk Plan A. Sessizlik anında yeni bir kaydedici başlatılır,
 *   ardından eskisi durdurulur. expo-audio'nun kayıt servisi, kayıtlı kaydedici sayısı sıfıra
 *   inince kendini durdurduğu için yeni kaydedici eskisi durmadan önce başlatılır (bindirme).
 *   Ölçülen şey: bindirme/boşluk süresi ve yeni segmentin başında sessizlik olup olmadığı.
 *
 * Her segmentten sonra oturum günlüğü `session.json` olarak diske yazılır; uygulama çökse de
 * o ana kadarki ölçümler kalır.
 */

import {
  AudioModule,
  requestNotificationPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { AppState, type AppStateStatus } from 'react-native';

import { completeFrames } from './adts';
import { DEFAULT_ROTATION, RotationDecider, type RotationConfig } from './rotation';

export type Strategy = 'stream' | 'rotate';

export type SpikeConfig = {
  strategy: Strategy;
  /** `stream` için parça süresi. */
  chunkMs: number;
  /** `rotate` için döndürme ayarları. */
  rotation: RotationConfig;
};

export type SegmentLog = {
  seq: number;
  fileName: string;
  bytes: number;
  /** Ses içeriğinin süresi (akışta ADTS çerçevelerinden, döndürmede kaydedicinin bildirdiği). */
  audioMs: number;
  startedAt: string;
  endedAt: string;
  /** Segmentin bittiği andaki uygulama durumu: arka planda mıydı? */
  appState: AppStateStatus;
  reason: 'chunk' | 'silence' | 'max' | 'stop';
  levelMinDb: number | null;
  levelAvgDb: number | null;
  levelMaxDb: number | null;
  /** -100 dB altındaki örneklerin oranı: 1'e yakınsa mikrofon kesilmiş olabilir. */
  deadRatio: number | null;
  /** `rotate`: yeni kaydedici başladıktan sonra eskisinin durmasına kadar geçen süre (ms). */
  overlapMs?: number;
  /** `rotate`: yeni kaydedicinin hazırlanma süresi (ms). */
  prepareMs?: number;
  skippedBytes?: number;
};

export type SpikeEvent = { at: string; type: string; detail?: string };

export type SpikeSession = {
  id: string;
  appVersion: string;
  device: string;
  config: SpikeConfig;
  startedAt: string;
  endedAt: string | null;
  segments: SegmentLog[];
  events: SpikeEvent[];
  /** Ana döngüdeki en büyük zamanlayıcı kayması: arka planda JS'in yavaşlayıp yavaşlamadığını gösterir. */
  maxTickDriftMs: number;
  backgroundMs: number;
};

export type SpikeStatus = {
  running: boolean;
  elapsedMs: number;
  levelDb: number | null;
  segments: number;
  lastError: string | null;
};

const TICK_MS = 250;

/** Android için kayıt ayarları: AAC, mono, 22 050 Hz, 48 kbps (README §6.3). */
function recorderOptions(extension: string, outputFormat: 'mpeg4' | 'aac_adts', fileName: string) {
  // expo-audio'nun useAudioRecorder kancası platform seçeneklerini düzleştirip doğrudan
  // AudioModule.AudioRecorder'a verir; motor React dışında çalıştığı için aynısını burada yapıyoruz.
  return {
    extension,
    sampleRate: 22050,
    numberOfChannels: 1,
    bitRate: 48000,
    isMeteringEnabled: true,
    directory: 'document',
    fileName,
    outputFormat,
    audioEncoder: 'aac',
  } as unknown as Partial<RecordingOptions>;
}

function nowIso() {
  return new Date().toISOString();
}

function uuid(): string {
  // Faz 0 için yeterli; asıl uygulamada UUIDv7 kullanılacak (lib/uuid7.ts).
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

class LevelStats {
  private sum = 0;
  private n = 0;
  private dead = 0;
  min: number | null = null;
  max: number | null = null;

  add(db: number) {
    this.sum += db;
    this.n += 1;
    if (db < -100) this.dead += 1;
    this.min = this.min === null ? db : Math.min(this.min, db);
    this.max = this.max === null ? db : Math.max(this.max, db);
  }

  summary() {
    return {
      levelMinDb: this.min,
      levelAvgDb: this.n ? Math.round((this.sum / this.n) * 10) / 10 : null,
      levelMaxDb: this.max,
      deadRatio: this.n ? Math.round((this.dead / this.n) * 1000) / 1000 : null,
    };
  }
}

export class SpikeEngine {
  private session: SpikeSession | null = null;
  private dir: Directory | null = null;
  private recorder: AudioRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private startedAtMs = 0;
  private segmentStartedAtMs = 0;
  private segmentStartedIso = '';
  private stats = new LevelStats();
  private levelDb: number | null = null;
  private lastError: string | null = null;
  private busy = false;
  private appState: AppStateStatus = (AppState.currentState ?? 'active') as AppStateStatus;
  private backgroundSince: number | null = null;
  private appStateSub: { remove(): void } | null = null;
  // stream
  private streamFile: File | null = null;
  private consumedBytes = 0;
  private lastChunkAtMs = 0;
  // rotate
  private decider: RotationDecider | null = null;

  constructor(
    private readonly appVersion: string,
    private readonly device: string,
    private readonly onChange: (status: SpikeStatus) => void,
  ) {}

  status(): SpikeStatus {
    return {
      running: this.timer !== null,
      elapsedMs: this.timer ? Date.now() - this.startedAtMs : 0,
      levelDb: this.levelDb,
      segments: this.session?.segments.length ?? 0,
      lastError: this.lastError,
    };
  }

  current(): SpikeSession | null {
    return this.session;
  }

  sessionDir(): Directory | null {
    return this.dir;
  }

  async start(config: SpikeConfig = { strategy: 'stream', chunkMs: 300_000, rotation: DEFAULT_ROTATION }) {
    if (this.timer) return;
    this.lastError = null;

    const mic = await requestRecordingPermissionsAsync();
    if (!mic.granted) throw new Error('Mikrofon izni verilmedi.');
    // Android 13+: izin yoksa kayıt bildirimi yalnızca görev yöneticisinde görünür.
    await requestNotificationPermissionsAsync().catch(() => undefined);

    await setAudioModeAsync({
      allowsRecording: true,
      allowsBackgroundRecording: true,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'doNotMix',
    });

    const id = uuid();
    const root = new Directory(Paths.document, 'spike');
    if (!root.exists) root.create();
    this.dir = new Directory(root, id);
    this.dir.create();

    this.session = {
      id,
      appVersion: this.appVersion,
      device: this.device,
      config,
      startedAt: nowIso(),
      endedAt: null,
      segments: [],
      events: [],
      maxTickDriftMs: 0,
      backgroundMs: 0,
    };

    this.appState = (AppState.currentState ?? 'active') as AppStateStatus;
    this.appStateSub = AppState.addEventListener('change', (next) => this.onAppState(next));

    const recorder = this.createRecorder(config.strategy, 0);
    await recorder.prepareToRecordAsync();
    recorder.record();
    this.recorder = recorder;

    this.startedAtMs = Date.now();
    this.segmentStartedAtMs = this.startedAtMs;
    this.segmentStartedIso = nowIso();
    this.lastChunkAtMs = this.startedAtMs;
    this.lastTick = this.startedAtMs;
    this.consumedBytes = 0;
    this.stats = new LevelStats();
    this.decider = config.strategy === 'rotate' ? new RotationDecider(config.rotation) : null;
    if (config.strategy === 'stream' && recorder.uri) this.streamFile = new File(recorder.uri);

    this.event('start', `strateji=${config.strategy}`);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.emit();
  }

  async stop() {
    if (!this.timer || !this.session) return;
    clearInterval(this.timer);
    this.timer = null;
    // Devam eden bir kesim/döndürme varsa bitmesini bekle.
    while (this.busy) await new Promise((r) => setTimeout(r, 50));
    this.busy = true;
    try {
      const recorder = this.recorder;
      if (recorder) {
        await recorder.stop();
        if (this.session.config.strategy === 'stream') {
          await this.cutChunk('stop');
        } else {
          await this.finishRotateSegment(recorder, 'stop', {});
        }
      }
    } catch (e) {
      this.fail(e);
    } finally {
      this.recorder = null;
      this.busy = false;
      this.appStateSub?.remove();
      this.appStateSub = null;
      if (this.backgroundSince !== null) {
        this.session.backgroundMs += Date.now() - this.backgroundSince;
        this.backgroundSince = null;
      }
      this.session.endedAt = nowIso();
      this.event('stop');
      this.persist();
      this.emit();
    }
  }

  private createRecorder(strategy: Strategy, seq: number): AudioRecorder {
    const name = strategy === 'stream' ? `${this.session!.id}_stream` : `${this.session!.id}_${seq}`;
    const opts =
      strategy === 'stream'
        ? recorderOptions('.aac', 'aac_adts', name)
        : recorderOptions('.m4a', 'mpeg4', name);
    // eslint-disable-next-line import/namespace -- AudioModule bir nesne; eklenti onu yanlışlıkla ad alanı sanıyor.
    return new AudioModule.AudioRecorder(opts);
  }

  private async tick() {
    const now = Date.now();
    const drift = now - this.lastTick - TICK_MS;
    this.lastTick = now;
    if (this.session && drift > this.session.maxTickDriftMs) this.session.maxTickDriftMs = drift;

    const recorder = this.recorder;
    if (!recorder || !this.session) return;
    const s = recorder.getStatus();
    if (typeof s.metering === 'number') {
      this.levelDb = s.metering;
      this.stats.add(s.metering);
      this.decider?.push({ t: now, db: s.metering });
    }

    if (!this.busy) {
      if (this.session.config.strategy === 'stream') {
        if (now - this.lastChunkAtMs >= this.session.config.chunkMs) {
          this.busy = true;
          try {
            await this.cutChunk('chunk');
          } catch (e) {
            this.fail(e);
          } finally {
            this.busy = false;
          }
        }
      } else {
        const decision = this.decider?.decide(this.segmentStartedAtMs, now) ?? null;
        if (decision) {
          this.busy = true;
          try {
            await this.rotate(decision);
          } catch (e) {
            this.fail(e);
          } finally {
            this.busy = false;
          }
        }
      }
    }
    this.emit();
  }

  /** Akış dosyasının yeni tamamlanmış çerçevelerini bir parça dosyasına kopyalar. */
  private async cutChunk(reason: 'chunk' | 'stop') {
    const session = this.session!;
    if (!this.streamFile && this.recorder?.uri) this.streamFile = new File(this.recorder.uri);
    const src = this.streamFile;
    if (!src || !src.exists) {
      this.event('chunk-skip', 'akış dosyası bulunamadı');
      return;
    }
    const handle = src.open(FileMode.ReadOnly);
    let data: Uint8Array;
    try {
      const size = handle.size ?? 0;
      handle.offset = this.consumedBytes;
      data = await handle.readBytes(Math.max(0, size - this.consumedBytes));
    } finally {
      handle.close();
    }
    const frames = completeFrames(data);
    if (frames.bytes === 0 && reason === 'chunk') {
      this.event('chunk-empty', `okunan=${data.length}`);
      this.lastChunkAtMs = Date.now();
      return;
    }
    const seq = session.segments.length;
    const fileName = `${String(seq).padStart(3, '0')}.aac`;
    const out = new File(this.dir!, fileName);
    out.create();
    out.writeSync(data.subarray(0, frames.bytes));
    this.consumedBytes += frames.bytes;

    session.segments.push({
      seq,
      fileName,
      bytes: frames.bytes,
      audioMs: Math.round(frames.durationMs),
      startedAt: this.segmentStartedIso,
      endedAt: nowIso(),
      appState: this.appState,
      reason,
      skippedBytes: frames.skippedBytes,
      ...this.stats.summary(),
    });
    this.lastChunkAtMs = Date.now();
    this.segmentStartedIso = nowIso();
    this.stats = new LevelStats();
    this.persist();
  }

  /** Yeni kaydediciyi başlatır, ardından eskisini durdurur (bindirmeli döndürme). */
  private async rotate(reason: 'silence' | 'max') {
    const session = this.session!;
    const old = this.recorder!;
    const nextSeq = session.segments.length + 1;
    const next = this.createRecorder('rotate', nextSeq);

    const t0 = Date.now();
    await next.prepareToRecordAsync();
    const prepared = Date.now();
    next.record();
    const nextStarted = Date.now();
    this.recorder = next;

    await old.stop();
    const oldStopped = Date.now();

    await this.finishRotateSegment(old, reason, {
      overlapMs: oldStopped - nextStarted,
      prepareMs: prepared - t0,
    });
    this.segmentStartedAtMs = nextStarted;
    this.decider?.onRotated();
  }

  private async finishRotateSegment(
    recorder: AudioRecorder,
    reason: SegmentLog['reason'],
    timing: { overlapMs?: number; prepareMs?: number },
  ) {
    const session = this.session!;
    const seq = session.segments.length;
    const fileName = `${String(seq).padStart(3, '0')}.m4a`;
    const uri = recorder.uri;
    let bytes = 0;
    if (uri) {
      const src = new File(uri);
      if (src.exists) {
        const dest = new File(this.dir!, fileName);
        src.moveSync(dest);
        bytes = dest.size ?? 0;
      } else {
        this.event('segment-missing', uri);
      }
    }
    const status = recorder.getStatus();
    session.segments.push({
      seq,
      fileName,
      bytes,
      audioMs: Math.round(status.durationMillis ?? 0),
      startedAt: this.segmentStartedIso,
      endedAt: nowIso(),
      appState: this.appState,
      reason,
      ...timing,
      ...this.stats.summary(),
    });
    this.segmentStartedIso = nowIso();
    this.stats = new LevelStats();
    this.persist();
  }

  private onAppState(next: AppStateStatus) {
    if (!this.session) return;
    const now = Date.now();
    if (next !== 'active' && this.backgroundSince === null) this.backgroundSince = now;
    if (next === 'active' && this.backgroundSince !== null) {
      this.session.backgroundMs += now - this.backgroundSince;
      this.backgroundSince = null;
    }
    this.appState = next;
    this.event('app-state', next);
  }

  private event(type: string, detail?: string) {
    this.session?.events.push({ at: nowIso(), type, detail });
  }

  private fail(e: unknown) {
    this.lastError = e instanceof Error ? e.message : String(e);
    this.event('error', this.lastError);
    this.persist();
  }

  private persist() {
    if (!this.session || !this.dir) return;
    try {
      const f = new File(this.dir, 'session.json');
      if (!f.exists) f.create();
      f.writeSync(JSON.stringify(this.session, null, 2));
    } catch {
      // Günlük yazılamazsa kaydı durdurmayız.
    }
  }

  private emit() {
    this.onChange(this.status());
  }
}
