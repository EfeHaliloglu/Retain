/**
 * Yerel oturum ve yükleme görevleri (Faz 4.2): içe aktarılan dosya önce telefonda bir oturum olur,
 * ağ olmasa da arşivde görünür; kuyruk sunucuya sırayla taşır (`session → import → finalize`).
 */
import { and, eq } from 'drizzle-orm';

import { atomic } from '@/db/atomic';
import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';
import { uuid7 } from '@/lib/uuid7';

/** Sunucunun kabul ettiği ses türleri (`services/api/app/storage.py` AUDIO_TYPES). */
const BY_EXT: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  webm: 'audio/webm',
};
const ACCEPTED = new Set([
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/aacp',
  'audio/x-aac',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/ogg',
  'audio/opus',
  'audio/webm',
]);

/** Seçicinin verdiği tür güvenilmez (`application/octet-stream`, `audio/mp3`); uzantıya da bakılır. */
export function audioMime(name: string, mime: string | null | undefined): string | null {
  const m = (mime ?? '').split(';')[0].trim().toLowerCase();
  if (ACCEPTED.has(m)) return m;
  if (m === 'audio/mp3') return 'audio/mpeg';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return BY_EXT[ext] ?? null;
}

/** "fizik1_ders1_full.m4a" → "fizik1 ders1 full" (kullanıcı sonra değiştirebilir). */
export function titleFromFile(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/[_]+/g, ' ')
    .trim();
  return base.slice(0, 200) || 'İçe aktarılan kayıt';
}

/** Kart dili (README §5.10, S8): kaynak dil, hep Türkçe ya da terim kaynak dilde + açıklama Türkçe. */
export const CARD_LANG_MODES = ['same', 'tr', 'bilingual'] as const;
export type CardLangMode = (typeof CARD_LANG_MODES)[number];

/** Yerel satırdaki serbest metni sunucunun kabul ettiği değere indirger (bilinmeyen → `same`). */
export function toCardLangMode(v: string | null | undefined): CardLangMode {
  return (CARD_LANG_MODES as readonly string[]).includes(v ?? '') ? (v as CardLangMode) : 'same';
}

export type ImportInput = {
  sessionId?: string;
  courseId: string | null;
  /** Varsayılan `lecture`. */
  mode?: SessionMode;
  /** Kart ve test; verilmezse derste açık, toplantıda kapalı. */
  studyOutputs?: boolean;
  /** Ayarlardaki kart dili; verilmezse `same`. */
  cardLangMode?: CardLangMode;
  title: string;
  sourceLang: string;
  uri: string;
  sha256: string;
  mimeType: string;
  durationMs: number | null;
  /** Kaydın alındığı an (dosyanın değişme zamanı), yoksa şimdi. */
  recordedAt: Date | null;
  now?: number;
};

/** Tek işlemde oturum, kayıt ve üç görev. Dönen: oturum kimliği. */
export async function enqueueImport(db: AnyDb, input: ImportInput): Promise<string> {
  const now = input.now ?? Date.now();
  const id = input.sessionId ?? uuid7();
  const at = new Date(now);
  await atomic(db, async (tx) => {
    await tx.insert(schema.sessions).values({
      id,
      courseId: input.courseId,
      title: input.title,
      mode: input.mode ?? 'lecture',
      studyOutputs: input.studyOutputs ?? input.mode !== 'meeting',
      sourceLang: input.sourceLang,
      cardLangMode: input.cardLangMode ?? 'same',
      status: 'uploading',
      live: false,
      recordedAt: input.recordedAt ?? at,
      durationMs: input.durationMs,
      createdAt: at,
      updatedAt: at,
    });
    await tx.insert(schema.recordings).values({
      id: uuid7(),
      sessionId: id,
      seq: 0,
      uri: input.uri,
      offsetMs: 0,
      durationMs: input.durationMs ?? 0,
      sha256: input.sha256,
      mimeType: input.mimeType,
    });
    await tx.insert(schema.uploadTasks).values(
      (['session', 'import', 'finalize'] as const).map((kind) => ({
        id: uuid7(),
        sessionId: id,
        kind,
        createdAt: now,
      })),
    );
  });
  return id;
}

/** "Yeni ders": telefonda açılır, sunucuya ilk oturumuyla birlikte gider (`change_seq` 0). */
export async function createLocalCourse(
  db: AnyDb,
  input: {
    title: string;
    defaultLang: string;
    glyph?: string | null;
    now?: number;
  },
): Promise<string> {
  const id = uuid7();
  const at = new Date(input.now ?? Date.now());
  await db.insert(schema.courses).values({
    id,
    title: input.title.trim(),
    defaultLang: input.defaultLang,
    glyph: input.glyph ?? null,
    createdAt: at,
    updatedAt: at,
  });
  return id;
}

/** Oturumun not/işaret listesi değişti: listeyi gönderen görevi (yoksa açıp) yeniden sıraya koyar. */
export async function enqueueList(db: AnyDb, sessionId: string, kind: 'notes' | 'bookmarks', now = Date.now()) {
  const [task] = await db
    .select()
    .from(schema.uploadTasks)
    .where(and(eq(schema.uploadTasks.sessionId, sessionId), eq(schema.uploadTasks.kind, kind)));
  if (!task) {
    await db.insert(schema.uploadTasks).values({ id: uuid7(), sessionId, kind, seq: 1, createdAt: now });
    return;
  }
  await db
    .update(schema.uploadTasks)
    .set({
      seq: task.seq + 1,
      state: task.state === 'uploading' ? 'uploading' : 'pending',
      attempts: 0,
      nextAt: null,
      lastError: null,
    })
    .where(eq(schema.uploadTasks.id, task.id));
}

export type NoteDraft = { id?: string; atMs: number | null; text: string };

/** Not ekler ya da düzenler (`id` verilirse), sonra listeyi kuyruğa koyar. */
export async function saveNote(db: AnyDb, sessionId: string, draft: NoteDraft, now = Date.now()): Promise<string> {
  const id = draft.id ?? uuid7(now);
  const at = new Date(now);
  await db
    .insert(schema.notes)
    .values({ id, sessionId, atMs: draft.atMs, text: draft.text, uploadState: 'pending', updatedAt: at })
    .onConflictDoUpdate({
      target: schema.notes.id,
      set: { text: draft.text, atMs: draft.atMs, uploadState: 'pending', updatedAt: at },
    });
  await enqueueList(db, sessionId, 'notes', now);
  return id;
}

export async function deleteNote(db: AnyDb, sessionId: string, id: string, now = Date.now()): Promise<void> {
  await db.delete(schema.notes).where(eq(schema.notes.id, id));
  await enqueueList(db, sessionId, 'notes', now);
}

/** Fotoğraf: satır ve görev birlikte. `uri` uygulama klasöründe (silinmeyen) bir JPEG olmalı. */
export async function addPhoto(
  db: AnyDb,
  sessionId: string,
  photo: { uri: string; atMs: number | null },
  now = Date.now(),
): Promise<string> {
  const id = uuid7(now);
  await atomic(db, async (tx) => {
    await tx.insert(schema.boardPhotos).values({ id, sessionId, uri: photo.uri, atMs: photo.atMs });
    await tx.insert(schema.uploadTasks).values({ id: uuid7(now), sessionId, kind: 'image', ref: id, createdAt: now });
  });
  return id;
}

export type SessionMode = 'lecture' | 'meeting';

/**
 * Sessiz oturum (yalnızca not ve/veya fotoğraf, Faz 5.6, 5.9): oturum açılır, notlar ve fotoğraflar
 * eklenir, `finalize` en son gider. Dönen: oturum kimliği.
 */
export async function createQuietSession(
  db: AnyDb,
  input: {
    courseId: string | null;
    title: string | null;
    mode: SessionMode;
    studyOutputs?: boolean;
    cardLangMode?: CardLangMode;
    sourceLang: string;
    note: string | null;
    photoUris: string[];
    now?: number;
  },
): Promise<string> {
  const now = input.now ?? Date.now();
  const id = uuid7(now);
  const at = new Date(now);
  await atomic(db, async (tx) => {
    await tx.insert(schema.sessions).values({
      id,
      courseId: input.courseId,
      title: input.title,
      mode: input.mode,
      studyOutputs: input.studyOutputs ?? input.mode !== 'meeting',
      sourceLang: input.sourceLang,
      cardLangMode: input.cardLangMode ?? 'same',
      status: 'uploading',
      live: false,
      recordedAt: at,
      createdAt: at,
      updatedAt: at,
    });
    const tasks: (typeof schema.uploadTasks.$inferInsert)[] = [
      { id: uuid7(now), sessionId: id, kind: 'session', createdAt: now },
    ];
    if (input.note?.trim()) {
      await tx.insert(schema.notes).values({
        id: uuid7(now),
        sessionId: id,
        atMs: null,
        text: input.note.trim(),
        uploadState: 'pending',
        updatedAt: at,
      });
      tasks.push({ id: uuid7(now), sessionId: id, kind: 'notes', seq: 1, createdAt: now });
    }
    for (const uri of input.photoUris) {
      const photoId = uuid7(now);
      await tx.insert(schema.boardPhotos).values({ id: photoId, sessionId: id, uri, atMs: null });
      tasks.push({ id: uuid7(now), sessionId: id, kind: 'image', ref: photoId, createdAt: now });
    }
    tasks.push({ id: uuid7(now), sessionId: id, kind: 'finalize', createdAt: now });
    await tx.insert(schema.uploadTasks).values(tasks);
  });
  return id;
}
