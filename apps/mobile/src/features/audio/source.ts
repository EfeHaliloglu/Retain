/**
 * Yerel ses dosyası sorguları (Faz 7.1): oturumun telefondaki kayıt parçalarını ve döküm
 * zamanlarını okuyup `resolveClip` ile birleştirir. İnternet gerektirmez.
 */
import { asc, eq } from 'drizzle-orm';
import { File } from 'expo-file-system';

import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';

import { firstSourceMs, resolveClip, type LocalSegment, type ResolvedClip } from './clip';

export function fileExists(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/** Oturumun bu telefonda hâlâ duran kayıt parçaları (`offsetMs` sırasıyla). */
export async function loadSessionAudio(
  db: AnyDb,
  sessionId: string,
  exists: (uri: string) => boolean = fileExists,
): Promise<LocalSegment[]> {
  const rows = await db
    .select({
      seq: schema.recordings.seq,
      uri: schema.recordings.uri,
      offsetMs: schema.recordings.offsetMs,
      durationMs: schema.recordings.durationMs,
    })
    .from(schema.recordings)
    .where(eq(schema.recordings.sessionId, sessionId))
    .orderBy(asc(schema.recordings.offsetMs), asc(schema.recordings.seq));
  return rows.filter((r) => exists(r.uri));
}

export async function hasLocalAudio(
  db: AnyDb,
  sessionId: string,
  exists: (uri: string) => boolean = fileExists,
): Promise<boolean> {
  return (await loadSessionAudio(db, sessionId, exists)).length > 0;
}

export type ClipTarget = { atMs: number } | { sourceIds: readonly string[] };

/**
 * Verilen hedef (`atMs` ya da `sourceIds`) için telefondaki ses kesitini çözer.
 * Ses dosyası bu telefonda yoksa ya da kaynak zamanı çözülemiyorsa `null`.
 */
export async function resolveSessionClip(
  db: AnyDb,
  sessionId: string,
  target: ClipTarget,
  opts?: {
    leadMs?: number;
    durationMs?: number;
    startsSorted?: readonly number[];
    exists?: (uri: string) => boolean;
  },
): Promise<ResolvedClip | null> {
  const segments = await loadSessionAudio(db, sessionId, opts?.exists ?? fileExists);
  if (!segments.length) return null;

  let targetMs: number | null;
  if ('atMs' in target) {
    targetMs = target.atMs;
  } else {
    let starts = opts?.startsSorted;
    if (!starts) {
      const segs = await db
        .select({ startMs: schema.transcriptSegs.startMs })
        .from(schema.transcriptSegs)
        .where(eq(schema.transcriptSegs.sessionId, sessionId))
        .orderBy(asc(schema.transcriptSegs.startMs));
      starts = segs.map((s) => s.startMs);
    }
    targetMs = firstSourceMs(target.sourceIds, starts);
  }
  if (targetMs === null) return null;
  return resolveClip(segments, targetMs, { leadMs: opts?.leadMs, durationMs: opts?.durationMs });
}
