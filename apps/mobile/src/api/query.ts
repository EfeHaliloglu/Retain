/**
 * React Query ayarları. GET'ler geçici hatada (ağ, zaman aşımı, 408/429/5xx) iki kez daha denenir:
 * sunucu (uvicorn) boştaki bağlantıyı 5 sn'de kapattığı için tek tük "bağlantı koptu" görülür
 * (docs/PROGRESS.md, Faz 2 ortam notları). 4xx tekrar denenmez.
 */
import { QueryClient } from '@tanstack/react-query';

import { isApiError } from './errors';

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  return isApiError(error) ? error.retryable : true;
}

export function retryDelay(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 4000);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, retryDelay, staleTime: 30_000, networkMode: 'offlineFirst' },
      mutations: { retry: false, networkMode: 'offlineFirst' },
    },
  });
}
