/**
 * Yükleme kuyruğunun çalıştırıcısı (README §6.4, Faz 4.3). Durum makinesini (`queue.ts`)
 * SQLite'taki `upload_tasks` satırlarına uygular; ağ işlerini `Transport`'a bırakır (gerçeği
 * `transport.ts`, testte sahte). Her geçiş önce veritabanına yazılır, böylece uygulama herhangi
 * bir anda kapansa da açılışta `start()` kaldığı yerden sürdürür.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';

import { isApiError } from '@/api/errors';
import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';
import { createLogger } from '@/lib/logger';

import {
  failed,
  nextWake,
  onReconnect,
  pickNext,
  recover,
  retryNow,
  started,
  succeeded,
  type UploadTask,
} from './queue';

const log = createLogger('upload');

type SessionRow = typeof schema.sessions.$inferSelect;
type CourseRow = typeof schema.courses.$inferSelect;
type RecordingRow = typeof schema.recordings.$inferSelect;

/** Sunucuya giden işler. Hata `ApiError` olarak fırlar (`retryable` geçici olanı söyler). */
export type Transport = {
  ensureCourse(course: CourseRow): Promise<void>;
  putSession(session: SessionRow): Promise<void>;
  uploadImport(session: SessionRow, rec: RecordingRow, onProgress: (f: number) => void): Promise<void>;
  uploadSegment(session: SessionRow, rec: RecordingRow, onProgress: (f: number) => void): Promise<void>;
  /** Sunucudaki yeni durum döner (`transcribing` …). */
  finalize(session: SessionRow, expectedSegments: number): Promise<SessionRow['status']>;
};

export type Scheduler = (ms: number, fn: () => void) => () => void;
const realScheduler: Scheduler = (ms, fn) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

type Listener = () => void;

export class UploadRunner {
  private online = true;
  private stopped = false;
  private pumping: Promise<void> | null = null;
  private again = false;
  private cancelWake: (() => void) | null = null;
  private readonly inflight = new Set<Promise<void>>();
  private readonly progress = new Map<string, number>();
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly db: AnyDb,
    private readonly transport: Transport,
    private readonly now: () => number = Date.now,
    private readonly schedule: Scheduler = realScheduler,
  ) {}

  /** Açılışta: yarım kalan yüklemeleri geri al ve kuyruğu çalıştır. */
  async start(): Promise<void> {
    this.stopped = false;
    const tasks = await this.load();
    for (const t of tasks) {
      const r = recover(t);
      if (r !== t) await this.save(r);
    }
    await this.pump();
  }

  stop(): void {
    this.stopped = true;
    this.cancelWake?.();
    this.cancelWake = null;
  }

  /** Bağlantı durumu (expo-network). Gelince geri çekilmedekiler beklemeden denenir. */
  async setOnline(online: boolean): Promise<void> {
    const was = this.online;
    this.online = online;
    if (!online || was) return;
    for (const t of await this.load()) {
      const r = onReconnect(t);
      if (r !== t) await this.save(r);
    }
    await this.pump();
  }

  /** "Tekrar dene": oturumun takılı görevleri sıfırdan. */
  async retry(sessionId: string): Promise<void> {
    for (const t of await this.load(sessionId)) {
      const r = retryNow(t, true);
      if (r !== t) await this.save(r);
    }
    await this.pump();
  }

  /**
   * Sunucuda işleme hata verdiyse: `finalize` yeniden gönderilir (sunucu hata almış oturumda bunu
   * "yeniden dene" sayar, README §6.4).
   */
  async reprocess(sessionId: string): Promise<void> {
    await this.db
      .update(schema.uploadTasks)
      .set({ state: 'pending', attempts: 0, nextAt: null, lastError: null })
      .where(and(eq(schema.uploadTasks.sessionId, sessionId), eq(schema.uploadTasks.kind, 'finalize')));
    await this.pump();
  }

  /** Bir görevin yükleme oranı (0–1); yalnızca bellekte, ekran için. */
  progressOf(taskId: string): number | undefined {
    return this.progress.get(taskId);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Testler için: çalışan bütün işler bitene kadar bekle. */
  async idle(): Promise<void> {
    while (this.pumping || this.inflight.size) {
      await (this.pumping ?? Promise.all(this.inflight));
    }
  }

  /** Kuyruğa bak, yer varsa başlat. Aynı anda tek pompa; sürerken gelen çağrı bir tur daha ister. */
  pump(): Promise<void> {
    if (this.pumping) {
      this.again = true;
      return this.pumping;
    }
    this.pumping = (async () => {
      try {
        do {
          this.again = false;
          await this.pumpOnce();
        } while (this.again);
      } finally {
        this.pumping = null;
      }
    })();
    return this.pumping;
  }

  private async pumpOnce(): Promise<void> {
    if (this.stopped) return;
    this.cancelWake?.();
    this.cancelWake = null;
    const tasks = await this.load();
    const now = this.now();
    if (this.online) {
      for (const t of pickNext(tasks, now)) {
        const s = started(t);
        await this.save(s);
        const p: Promise<void> = this.run(s).finally(() => {
          this.inflight.delete(p);
          void this.pump();
        });
        this.inflight.add(p);
      }
    }
    const wake = nextWake(await this.load(), now);
    if (wake !== null) this.cancelWake = this.schedule(wake - now, () => void this.pump());
    this.emit();
  }

  private async run(task: UploadTask): Promise<void> {
    try {
      await this.execute(task);
      await this.save(succeeded(task));
    } catch (e) {
      const retryable = isApiError(e) ? e.retryable : true;
      const msg = isApiError(e) ? `${e.status ?? e.kind} ${e.code}` : e instanceof Error ? e.message : String(e);
      log.warn(`${task.kind} ${task.sessionId.slice(-6)}: ${msg}${retryable ? ' (yeniden denenecek)' : ''}`);
      await this.save(failed(task, this.now(), msg, retryable));
    } finally {
      this.progress.delete(task.id);
    }
  }

  private async execute(task: UploadTask): Promise<void> {
    const session = await this.sessionRow(task.sessionId);
    const onProgress = (f: number) => {
      this.progress.set(task.id, f);
      this.emit();
    };
    switch (task.kind) {
      case 'session': {
        if (session.courseId) {
          const [course] = await this.db.select().from(schema.courses).where(eq(schema.courses.id, session.courseId));
          // `change_seq` 0: ders telefonda açıldı, sunucuya hiç gitmedi.
          if (course && course.changeSeq === 0) await this.transport.ensureCourse(course);
        }
        await this.transport.putSession(session);
        return;
      }
      case 'import':
      case 'segment': {
        const rec = await this.recording(task.sessionId, task.seq);
        if (task.kind === 'import') await this.transport.uploadImport(session, rec, onProgress);
        else await this.transport.uploadSegment(session, rec, onProgress);
        await this.db
          .update(schema.recordings)
          .set({ uploadState: 'uploaded' })
          .where(eq(schema.recordings.id, rec.id));
        return;
      }
      case 'finalize': {
        const segs = await this.db
          .select({ id: schema.recordings.id })
          .from(schema.recordings)
          .where(eq(schema.recordings.sessionId, task.sessionId));
        const hasImport = (await this.load(task.sessionId)).some((t) => t.kind === 'import');
        const status = await this.transport.finalize(session, hasImport ? 0 : segs.length);
        await this.db
          .update(schema.sessions)
          .set({ status, updatedAt: new Date(this.now()) })
          .where(eq(schema.sessions.id, task.sessionId));
        return;
      }
    }
  }

  private async sessionRow(id: string): Promise<SessionRow> {
    const [s] = await this.db.select().from(schema.sessions).where(eq(schema.sessions.id, id));
    if (!s) throw new Error(`oturum yok: ${id}`);
    return s;
  }

  private async recording(sessionId: string, seq: number): Promise<RecordingRow> {
    const [r] = await this.db
      .select()
      .from(schema.recordings)
      .where(and(eq(schema.recordings.sessionId, sessionId), eq(schema.recordings.seq, seq)));
    if (!r) throw new Error(`kayıt yok: ${sessionId}#${seq}`);
    return r;
  }

  private async load(sessionId?: string): Promise<UploadTask[]> {
    const q = this.db.select().from(schema.uploadTasks);
    const rows = await (sessionId ? q.where(eq(schema.uploadTasks.sessionId, sessionId)) : q).orderBy(
      asc(schema.uploadTasks.createdAt),
    );
    return rows;
  }

  private async save(t: UploadTask): Promise<void> {
    const { id, ...rest } = t;
    await this.db.update(schema.uploadTasks).set(rest).where(eq(schema.uploadTasks.id, id));
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

/** Oturumun yükleme görevleri (arşiv ve işleme ekranı okur). */
export async function tasksFor(db: AnyDb, sessionIds: string[]): Promise<UploadTask[]> {
  if (sessionIds.length === 0) return [];
  return db.select().from(schema.uploadTasks).where(inArray(schema.uploadTasks.sessionId, sessionIds));
}
