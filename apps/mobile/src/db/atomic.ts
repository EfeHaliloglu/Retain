/**
 * Birden çok yazmayı tek işlemde yapar. Drizzle'ın `db.transaction`'ı expo-sqlite (eşzamanlı)
 * sürücüsünde async geri çağrıyla kullanılamaz: ilk `await`'ten sonra `commit` eder ve kalan
 * yazmalar işlemin dışında kalır. Burada `begin`/`commit` açıkça çalıştırılır.
 */
import { sql } from 'drizzle-orm';

import type { AnyDb } from '@/features/sync/apply';

export async function atomic(db: AnyDb, fn: (db: AnyDb) => Promise<void>): Promise<void> {
  await db.run(sql`begin`);
  try {
    await fn(db);
    await db.run(sql`commit`);
  } catch (e) {
    await db.run(sql`rollback`);
    throw e;
  }
}
