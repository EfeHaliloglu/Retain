/**
 * Yoğuşmanın oturum başına yalnızca bir kez oynamasını sağlar (README §7.6, Faz 8.1).
 * Bilgi yerel `kv` tablosunda (`condensed:<sessionId>`) saklanır.
 */
import { eq } from 'drizzle-orm';

import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';

const keyOf = (sessionId: string) => `condensed:${sessionId}`;

export async function hasSeenCondensation(db: AnyDb, sessionId: string): Promise<boolean> {
  const [row] = await db
    .select({ value: schema.syncMeta.value })
    .from(schema.syncMeta)
    .where(eq(schema.syncMeta.key, keyOf(sessionId)));
  return row?.value === '1';
}

export async function markCondensationSeen(db: AnyDb, sessionId: string): Promise<void> {
  await db
    .insert(schema.syncMeta)
    .values({ key: keyOf(sessionId), value: '1' })
    .onConflictDoUpdate({ target: schema.syncMeta.key, set: { value: '1' } });
}
