/**
 * Yerel oturum ve yükleme görevleri (Faz 4.2): içe aktarılan dosya önce telefonda bir oturum olur,
 * ağ olmasa da arşivde görünür; kuyruk sunucuya sırayla taşır (`session → import → finalize`).
 */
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

export type ImportInput = {
  sessionId?: string;
  courseId: string | null;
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
      mode: 'lecture',
      sourceLang: input.sourceLang,
      cardLangMode: 'same',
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
