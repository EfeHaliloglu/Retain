import { eq } from 'drizzle-orm';

import { ApiError } from '@/api/errors';
import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';

import {
  audioMime,
  createLocalCourse,
  createQuietSession,
  enqueueImport,
  saveNote,
  titleFromFile,
  toCardLangMode,
} from './enqueue';
import { UploadRunner, type Transport } from './runner';

const SHA = 'a'.repeat(64);

type Call = string;
function fakeTransport(script: Partial<Record<keyof Transport, (() => void)[]>> = {}) {
  const calls: Call[] = [];
  const sentNotes: string[][] = [];
  const step = (name: keyof Transport) => {
    calls.push(name);
    script[name]?.shift()?.();
  };
  const t: Transport = {
    async ensureCourse() {
      step('ensureCourse');
    },
    async putSession() {
      step('putSession');
    },
    async uploadImport(_s, _r, onProgress) {
      onProgress(0.5);
      step('uploadImport');
    },
    async uploadSegment() {
      step('uploadSegment');
    },
    async uploadImage() {
      step('uploadImage');
    },
    async putNotes(_s, notes) {
      sentNotes.push(notes.map((n) => n.text));
      step('putNotes');
    },
    async putBookmarks() {
      step('putBookmarks');
    },
    async finalize() {
      step('finalize');
      return 'transcribing';
    },
  };
  return { t, calls, sentNotes };
}

/** Elle ilerleyen saat ve zamanlayıcı. */
function fakeClock() {
  let now = 1_000_000;
  let timer: { at: number; fn: () => void } | null = null;
  return {
    now: () => now,
    schedule: (ms: number, fn: () => void) => {
      timer = { at: now + ms, fn };
      return () => {
        timer = null;
      };
    },
    get wakeAt() {
      return timer?.at ?? null;
    },
    advanceTo(t: number) {
      now = t;
      const due = timer && timer.at <= now ? timer : null;
      if (due) {
        timer = null;
        due.fn();
      }
    },
  };
}

let db: AnyDb;
beforeEach(() => {
  db = createTestDb().db as unknown as AnyDb;
});

async function importOne(courseId: string | null = null) {
  return enqueueImport(db, {
    courseId,
    title: 'Fizik 1 ders 1',
    sourceLang: 'tr',
    uri: 'file:///data/imports/a.m4a',
    sha256: SHA,
    mimeType: 'audio/mp4',
    durationMs: 3_240_000,
    recordedAt: null,
    now: 1000,
  });
}

const states = async () => (await db.select().from(schema.uploadTasks)).map((t) => `${t.kind}:${t.state}`).sort();

test('içe aktarma sırayla yüklenir ve oturum işlemeye geçer', async () => {
  const courseId = await createLocalCourse(db, {
    title: 'Fizik 1',
    defaultLang: 'tr',
  });
  const id = await importOne(courseId);
  const { t, calls } = fakeTransport();
  const clock = fakeClock();
  const r = new UploadRunner(db, t, clock.now, clock.schedule);
  await r.start();
  await r.idle();
  expect(calls).toEqual(['ensureCourse', 'putSession', 'uploadImport', 'finalize']);
  expect(await states()).toEqual(['finalize:uploaded', 'import:uploaded', 'session:uploaded']);
  const [s] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, id));
  expect(s.status).toBe('transcribing');
  expect((await db.select().from(schema.recordings))[0].uploadState).toBe('uploaded');
});

test('senkronlanmış ders yeniden oluşturulmaz', async () => {
  const courseId = await createLocalCourse(db, {
    title: 'Fizik 1',
    defaultLang: 'tr',
  });
  await db.update(schema.courses).set({ changeSeq: 4 }).where(eq(schema.courses.id, courseId));
  await importOne(courseId);
  const { t, calls } = fakeTransport();
  const r = new UploadRunner(db, t);
  await r.start();
  await r.idle();
  expect(calls[0]).toBe('putSession');
});

test('ağ hatası geri çekilmeyle yeniden denenir', async () => {
  await importOne();
  const offline = () => {
    throw new ApiError('network', null, 'network', 'ağ yok');
  };
  const { t, calls } = fakeTransport({ uploadImport: [offline, offline] });
  const clock = fakeClock();
  const r = new UploadRunner(db, t, clock.now, clock.schedule);
  await r.start();
  await r.idle();
  expect(await states()).toEqual(['finalize:pending', 'import:failed', 'session:uploaded']);
  expect(clock.wakeAt).toBe(clock.now() + 2000);

  clock.advanceTo(clock.now() + 2000);
  await r.idle();
  expect(clock.wakeAt).toBe(clock.now() + 4000);

  clock.advanceTo(clock.now() + 4000);
  await r.idle();
  expect(calls.filter((c) => c === 'uploadImport')).toHaveLength(3);
  expect(await states()).toEqual(['finalize:uploaded', 'import:uploaded', 'session:uploaded']);
});

test('kalıcı hata bekler; Tekrar dene ile sürer', async () => {
  const id = await importOne();
  const bad = () => {
    throw new ApiError('http', 415, 'unsupported_media_type', 'Desteklenmeyen ses türü');
  };
  const { t } = fakeTransport({ uploadImport: [bad] });
  const clock = fakeClock();
  const r = new UploadRunner(db, t, clock.now, clock.schedule);
  await r.start();
  await r.idle();
  const [imp] = await db.select().from(schema.uploadTasks).where(eq(schema.uploadTasks.kind, 'import'));
  expect(imp).toMatchObject({
    state: 'failed',
    nextAt: null,
    lastError: '415 unsupported_media_type',
  });
  expect(clock.wakeAt).toBeNull();

  await r.retry(id);
  await r.idle();
  expect(await states()).toEqual(['finalize:uploaded', 'import:uploaded', 'session:uploaded']);
});

test('çevrimdışıyken başlamaz; bağlantı gelince geri çekilmeyi beklemeden dener', async () => {
  await importOne();
  const offline = () => {
    throw new ApiError('network', null, 'network', 'ağ yok');
  };
  const { t, calls } = fakeTransport({ putSession: [offline] });
  const clock = fakeClock();
  const r = new UploadRunner(db, t, clock.now, clock.schedule);
  await r.start();
  await r.idle();
  expect(calls).toEqual(['putSession']);
  await r.setOnline(false);
  await r.pump();
  await r.idle();
  expect(calls).toHaveLength(1);
  await r.setOnline(true);
  await r.idle();
  expect(calls).toEqual(['putSession', 'putSession', 'uploadImport', 'finalize']);
});

test('uygulama yükleme sırasında kapandıysa açılışta kaldığı yerden sürer', async () => {
  await importOne();
  // Önceki çalıştırma: oturum gitti, içe aktarma yüklenirken uygulama öldü.
  await db.update(schema.uploadTasks).set({ state: 'uploaded' }).where(eq(schema.uploadTasks.kind, 'session'));
  await db.update(schema.uploadTasks).set({ state: 'uploading' }).where(eq(schema.uploadTasks.kind, 'import'));
  const { t, calls } = fakeTransport();
  const r = new UploadRunner(db, t);
  await r.start();
  await r.idle();
  expect(calls).toEqual(['uploadImport', 'finalize']);
});

test('aynı anda en çok iki yükleme', async () => {
  for (let i = 0; i < 3; i++) await importOne();
  let active = 0;
  let peak = 0;
  const gate: (() => void)[] = [];
  const slow = async () => {
    active++;
    peak = Math.max(peak, active);
    await new Promise<void>((res) => gate.push(res));
    active--;
  };
  const t: Transport = {
    ensureCourse: async () => {},
    putSession: slow,
    uploadImport: slow,
    uploadSegment: slow,
    uploadImage: slow,
    putNotes: slow,
    putBookmarks: slow,
    finalize: async () => 'transcribing',
  };
  const r = new UploadRunner(db, t);
  const started = r.start();
  for (let i = 0; i < 200 && (gate.length || active || i < 5); i++) {
    await new Promise((res) => setTimeout(res, 1));
    gate.shift()?.();
  }
  await started;
  await r.idle();
  expect(peak).toBe(2);
  expect((await states()).every((s) => s.endsWith(':uploaded'))).toBe(true);
});

test('sunucuda işleme hata verince finalize yeniden gider', async () => {
  const id = await importOne();
  const { t, calls } = fakeTransport();
  const r = new UploadRunner(db, t);
  await r.start();
  await r.idle();
  await r.reprocess(id);
  await r.idle();
  expect(calls.filter((c) => c === 'finalize')).toHaveLength(2);
  expect(calls.filter((c) => c === 'uploadImport')).toHaveLength(1);
});

test('ses türü ve başlık dosyadan', () => {
  expect(audioMime('ders.m4a', 'application/octet-stream')).toBe('audio/mp4');
  expect(audioMime('ders.mp3', 'audio/mp3')).toBe('audio/mpeg');
  expect(audioMime('ders.bin', 'audio/x-m4a')).toBe('audio/x-m4a');
  expect(audioMime('belge.pdf', 'application/pdf')).toBeNull();
  expect(titleFromFile('fizik1_ders1_full.m4a')).toBe('fizik1 ders1 full');
});

test('yalnızca not ve fotoğraf: oturum, içerik, en son finalize', async () => {
  const id = await createQuietSession(db, {
    courseId: null,
    title: null,
    mode: 'lecture',
    sourceLang: 'tr',
    note: 'Vizede çıkacak: kilogramın tanımı',
    photoUris: ['file:///p1.jpg', 'file:///p2.jpg'],
    now: 1000,
  });
  const { t, calls, sentNotes } = fakeTransport();
  const r = new UploadRunner(db, t);
  await r.start();
  await r.idle();
  expect(calls[0]).toBe('putSession');
  expect(calls.at(-1)).toBe('finalize');
  expect(calls.filter((c) => c === 'uploadImage')).toHaveLength(2);
  expect(sentNotes).toEqual([['Vizede çıkacak: kilogramın tanımı']]);
  const photos = await db.select().from(schema.boardPhotos).where(eq(schema.boardPhotos.sessionId, id));
  expect(photos.every((p) => p.uploadState === 'uploaded' && p.atMs === null)).toBe(true);
  expect((await db.select().from(schema.notes))[0].uploadState).toBe('uploaded');
});

test('not listesi yüklenirken yeni not eklenirse liste yeniden gönderilir', async () => {
  const id = await importOne();
  await db.update(schema.uploadTasks).set({ state: 'uploaded' }).where(eq(schema.uploadTasks.sessionId, id));
  await saveNote(db, id, { atMs: 60_000, text: 'ilk' }, 2000);
  let added = false;
  const { t: base, sentNotes } = fakeTransport();
  const t: Transport = {
    ...base,
    async putNotes(s, notes) {
      await base.putNotes(s, notes);
      // İlk gönderim sürerken (yanıt gelmeden) kullanıcı ikinci notu yazıyor.
      if (!added) {
        added = true;
        await saveNote(db, id, { atMs: 120_000, text: 'ikinci' }, 3000);
      }
    },
  };
  const r = new UploadRunner(db, t);
  await r.start();
  await r.idle();
  await r.pump();
  await r.idle();
  expect(sentNotes.at(-1)?.sort()).toEqual(['ikinci', 'ilk']);
  const [task] = await db.select().from(schema.uploadTasks).where(eq(schema.uploadTasks.kind, 'notes'));
  expect(task.state).toBe('uploaded');
  expect((await db.select().from(schema.notes)).every((n) => n.uploadState === 'uploaded')).toBe(true);
});

test('kart dili ayarı oturumla sunucuya gider (S8)', async () => {
  const imported = await enqueueImport(db, {
    courseId: null,
    cardLangMode: 'bilingual',
    title: 'Algorithms 1',
    sourceLang: 'en',
    uri: 'file:///data/imports/b.m4a',
    sha256: SHA,
    mimeType: 'audio/mp4',
    durationMs: 60_000,
    recordedAt: null,
    now: 1000,
  });
  const quiet = await createQuietSession(db, {
    courseId: null,
    title: null,
    mode: 'lecture',
    cardLangMode: 'tr',
    sourceLang: 'en',
    note: 'Amortized analysis',
    photoUris: [],
    now: 2000,
  });
  const plain = await importOne();
  const sent: Record<string, string> = {};
  const { t } = fakeTransport();
  const r = new UploadRunner(db, {
    ...t,
    async putSession(s) {
      sent[s.id] = toCardLangMode(s.cardLangMode);
    },
  });
  await r.start();
  await r.idle();
  expect(sent).toEqual({ [imported]: 'bilingual', [quiet]: 'tr', [plain]: 'same' });
});

test('bilinmeyen kart dili değeri `same` olur', () => {
  expect(toCardLangMode('bilingual')).toBe('bilingual');
  expect(toCardLangMode('tr')).toBe('tr');
  expect(toCardLangMode('source')).toBe('same');
  expect(toCardLangMode(null)).toBe('same');
});
