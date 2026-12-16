/**
 * Kuyruğun gerçek ağ tarafı. JSON çağrılar openapi-fetch ile; ses dosyaları `File.upload` ile
 * (yerel çok parçalı yükleme, dosya JS belleğine alınmaz, ilerleme bildirir).
 */
import { File, UploadType } from 'expo-file-system';

import { unwrap, type Api, type Connection } from '@/api/client';
import { ApiError, fromProblem } from '@/api/errors';
import { sessionSchema } from '@/api/schemas';

import { toCardLangMode, type SessionMode } from './enqueue';
import type { Transport } from './runner';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function parseBody(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

async function upload(
  conn: Connection,
  path: string,
  uri: string,
  mimeType: string,
  parameters: Record<string, string>,
  onProgress: (f: number) => void,
): Promise<void> {
  const file = new File(uri);
  if (!file.exists) throw new ApiError('http', null, 'file_missing', 'Ses dosyası telefonda bulunamadı');
  let res;
  try {
    res = await file.upload(`${conn.baseUrl}${path}`, {
      httpMethod: 'PUT',
      uploadType: UploadType.MULTIPART,
      fieldName: 'file',
      mimeType,
      parameters,
      headers: {
        Authorization: `Bearer ${conn.token}`,
        Accept: 'application/json',
      },
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes > 0) onProgress(bytesSent / totalBytes);
      },
    });
  } catch (e) {
    throw new ApiError('network', null, 'network', e instanceof Error ? e.message : 'ağ hatası');
  }
  if (res.status < 200 || res.status >= 300) throw fromProblem(res.status, parseBody(res.body));
}

export function createTransport(api: Api, conn: Connection): Transport {
  return {
    async ensureCourse(c) {
      await unwrap(
        api.POST('/v1/courses', {
          body: {
            id: c.id,
            title: c.title,
            glyph: c.glyph,
            default_lang: c.defaultLang,
            glossary: c.glossary,
          },
        }),
      );
    },
    async putSession(s) {
      await unwrap(
        api.PUT('/v1/sessions/{session_id}', {
          params: { path: { session_id: s.id } },
          body: {
            course_id: s.courseId,
            mode: s.mode as SessionMode,
            study_outputs: s.studyOutputs,
            title: s.title,
            live: s.live,
            source_lang: s.sourceLang,
            card_lang_mode: toCardLangMode(s.cardLangMode),
            recorded_at: iso(s.recordedAt),
          },
        }),
      );
    },
    async uploadImport(s, rec, onProgress) {
      const params: Record<string, string> = { sha256: rec.sha256 };
      if (rec.durationMs > 0) params.duration_ms = String(rec.durationMs);
      await upload(conn, `/v1/sessions/${s.id}/import`, rec.uri, rec.mimeType, params, onProgress);
    },
    async uploadSegment(s, rec, onProgress) {
      await upload(
        conn,
        `/v1/sessions/${s.id}/segments/${rec.seq}`,
        rec.uri,
        rec.mimeType,
        {
          sha256: rec.sha256,
          offset_ms: String(rec.offsetMs),
          duration_ms: String(rec.durationMs),
        },
        onProgress,
      );
    },
    async uploadImage(s, photo, onProgress) {
      const params: Record<string, string> = {};
      if (photo.atMs !== null) params.at_ms = String(photo.atMs);
      await upload(conn, `/v1/sessions/${s.id}/images/${photo.id}`, photo.uri, 'image/jpeg', params, onProgress);
    },
    async putNotes(s, notes) {
      await unwrap(
        api.PUT('/v1/sessions/{session_id}/notes', {
          params: { path: { session_id: s.id } },
          body: notes.map((n) => ({ id: n.id, at_ms: n.atMs, text: n.text })),
        }),
      );
    },
    async putBookmarks(s, bookmarks) {
      await unwrap(
        api.PUT('/v1/sessions/{session_id}/bookmarks', {
          params: { path: { session_id: s.id } },
          body: bookmarks.map((b) => ({ id: b.id, at_ms: b.atMs, note: b.note })),
        }),
      );
    },
    async finalize(s, expectedSegments) {
      const out = await unwrap(
        api.POST('/v1/sessions/{session_id}/finalize', {
          params: { path: { session_id: s.id } },
          body: {
            expected_segments: expectedSegments,
            duration_ms: s.durationMs,
          },
        }),
        sessionSchema,
      );
      return out.status;
    },
  };
}
