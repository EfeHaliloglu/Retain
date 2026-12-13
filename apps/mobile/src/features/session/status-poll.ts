/**
 * İşleme durumu yoklaması (README §8.4, Faz 4.4): 2 saniyede bir, `ETag` ile. Değişmediyse sunucu
 * 304 döner ve bir önceki yanıt kullanılır (gövde gelmez, telefonun pili ve verisi korunur).
 */
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';

import { ApiError, fromProblem } from '@/api/errors';
import { statusSchema, type SessionStatusOut } from '@/api/schemas';
import { useConnection } from '@/state/connection';

export const POLL_MS = 2000;

export function useStatusPoll(sessionId: string, enabled: boolean) {
  const api = useConnection((s) => s.api);
  const last = useRef<{ etag: string; data: SessionStatusOut } | null>(null);
  return useQuery({
    queryKey: ['status', sessionId],
    enabled: enabled && !!api,
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === 'ready' || s === 'partial' || s === 'failed' ? false : POLL_MS;
    },
    retry: false,
    queryFn: async (): Promise<SessionStatusOut> => {
      const prev = last.current;
      const { data, error, response } = await api!.GET('/v1/sessions/{session_id}/status', {
        params: { path: { session_id: sessionId } },
        headers: prev ? { 'If-None-Match': prev.etag } : {},
      });
      if (response.status === 304 && prev) return prev.data;
      if (!response.ok || error !== undefined) throw fromProblem(response.status, error);
      const parsed = statusSchema.safeParse(data);
      if (!parsed.success) throw new ApiError('invalid_response', response.status, 'invalid_response', 'durum');
      const etag = response.headers.get('etag');
      last.current = etag ? { etag, data: parsed.data } : null;
      return parsed.data;
    },
  });
}
