/**
 * İçe aktarma (Faz 4.2): telefonun kayıt uygulamasından bir ses dosyası seçilir, uygulamanın
 * belge klasörüne taşınır (önbellek silinebilir, belge klasörü silinmez), SHA-256'sı alınır ve
 * yerel oturum kuyruğa girer. Sunucu dosyayı kendisi ~5 dakikalık parçalara böler.
 */
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

import type { AnyDb } from '@/features/sync/apply';
import { sha256Hex } from '@/lib/hash';
import { uuid7 } from '@/lib/uuid7';

import { audioMime, enqueueImport, titleFromFile, type CardLangMode, type SessionMode } from './enqueue';

export class ImportError extends Error {
  constructor(readonly code: 'unsupported_type' | 'copy_failed') {
    super(code);
    this.name = 'ImportError';
  }
}

export type Picked = {
  uri: string;
  name: string;
  size: number | null;
  mimeType: string;
  lastModified: number | null;
};

/** Seçici; vazgeçilirse `null`. */
export async function pickAudio(): Promise<Picked | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: 'audio/*',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const mimeType = audioMime(a.name, a.mimeType);
  if (!mimeType) throw new ImportError('unsupported_type');
  return {
    uri: a.uri,
    name: a.name,
    size: a.size ?? null,
    mimeType,
    lastModified: a.lastModified ?? null,
  };
}

function importsDir(): Directory {
  const dir = new Directory(Paths.document, 'imports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/**
 * Seçilen dosyayı taşır, özetler ve kuyruğa ekler. `onHashProgress` 0–1 (büyük dosyada saniyeler
 * sürer). Dönen: yeni oturumun kimliği.
 */
export async function importPicked(
  db: AnyDb,
  picked: Picked,
  opts: {
    courseId: string | null;
    mode?: SessionMode;
    studyOutputs?: boolean;
    cardLangMode?: CardLangMode;
    sourceLang: string;
    onHashProgress?: (f: number) => void;
  },
): Promise<string> {
  const sessionId = uuid7();
  const ext = picked.name.includes('.') ? picked.name.split('.').pop()!.toLowerCase() : 'audio';
  const dest = new File(importsDir(), `${sessionId}.${ext}`);
  try {
    await new File(picked.uri).move(dest);
  } catch {
    throw new ImportError('copy_failed');
  }
  const total = picked.size ?? dest.size ?? 0;
  const handle = dest.open();
  let sha: string;
  try {
    sha = await sha256Hex(
      (n) => handle.readBytes(n),
      (b) => total > 0 && opts.onHashProgress?.(Math.min(1, b / total)),
    );
  } finally {
    handle.close();
  }
  return enqueueImport(db, {
    sessionId,
    courseId: opts.courseId,
    mode: opts.mode,
    studyOutputs: opts.studyOutputs,
    cardLangMode: opts.cardLangMode,
    title: titleFromFile(picked.name),
    sourceLang: opts.sourceLang,
    uri: dest.uri,
    sha256: sha,
    mimeType: picked.mimeType,
    durationMs: null,
    recordedAt: picked.lastModified ? new Date(picked.lastModified) : null,
  });
}
