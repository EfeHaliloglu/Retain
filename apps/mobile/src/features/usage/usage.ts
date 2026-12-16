/**
 * Maliyet (S7, Faz 7.11): sunucunun `GET /v1/usage` özeti. Tutarlar tahmindir (sunucudaki
 * `pricing.toml`); bütçe sunucuda `MONTHLY_BUDGET_USD` ile ayarlanır, telefondan değişmez.
 * Ay sunucunun içinde bulunduğu aydır (UTC), telefon ay göndermez.
 */
import { useQuery } from '@tanstack/react-query';

import { unwrap } from '@/api/client';
import { usageSchema, type Usage } from '@/api/schemas';
import type { Lang } from '@/i18n';
import { useConnection } from '@/state/connection';

/** Arşivdeki uyarı uzun süre açık kalan ekranda da güncel kalsın diye. */
export const USAGE_REFRESH_MS = 5 * 60_000;
/** Bütçenin bu oranı harcanınca "bitmek üzere" denir. */
export const NEAR_RATIO = 0.8;

export function useUsage() {
  const api = useConnection((s) => s.api);
  const baseUrl = useConnection((s) => s.baseUrl);
  return useQuery({
    queryKey: ['usage', baseUrl],
    enabled: !!api,
    refetchInterval: USAGE_REFRESH_MS,
    queryFn: () => unwrap(api!.GET('/v1/usage'), usageSchema),
  });
}

export type BudgetLevel = 'unlimited' | 'ok' | 'near' | 'exceeded';

export function budgetLevel(u: Pick<Usage, 'budget_usd' | 'spent_usd' | 'budget_exceeded'>): BudgetLevel {
  if (u.budget_exceeded) return 'exceeded';
  if (u.budget_usd === null || u.budget_usd <= 0) return 'unlimited';
  return u.spent_usd >= u.budget_usd * NEAR_RATIO ? 'near' : 'ok';
}

/** Dolar, dile göre: Türkçe `1,23 $`, İngilizce `$1.23`. Bir sentin altı `< 0,01 $`. */
export function formatUsd(n: number, l: Lang): string {
  const tiny = n > 0 && n < 0.005;
  const v = (tiny ? 0.01 : n).toLocaleString(l === 'tr' ? 'tr-TR' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const s = l === 'tr' ? `${v} $` : `$${v}`;
  return tiny ? `< ${s}` : s;
}

/** `2026-12` → "Aralık 2026" / "December 2026". */
export function formatMonth(month: string, l: Lang): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(l === 'tr' ? 'tr-TR' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Sunucunun bütçe yüzünden bekleyen işler için verdiği kod (`status.error`, 402 `type`). */
export const BUDGET_EXCEEDED = 'budget_exceeded';
