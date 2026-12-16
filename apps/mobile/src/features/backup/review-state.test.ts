import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';

import {
  BACKUP_SCHEMA_VERSION,
  BackupError,
  exportReviewState,
  lastBackupAt,
  restoreReviewState,
  setLastBackupAt,
} from './review-state';

const T0 = new Date(2026, 11, 14, 12, 0);

describe('review-state backup (Faz 9.3)', () => {
  let db: AnyDb;

  beforeEach(async () => {
    db = (await createTestDb()).db;
    await db.insert(schema.cardState).values({
      cardId: 'k1',
      due: T0,
      state: 2,
      reps: 4,
      lapses: 1,
      lastReview: T0,
      fsrs: { stability: 12.5 },
      deletedAt: null,
    });
    await db.insert(schema.reviewLogs).values({
      id: 'l1',
      cardId: 'k1',
      rating: 3,
      state: 0,
      reviewedAt: T0,
      fsrs: { prev: true },
    });
  });

  it('tekrar durumunu dışa aktarıp yeni veritabanına kayıpsız geri yükler', async () => {
    const exported = await exportReviewState(db, T0);
    expect(exported.schema_version).toBe(BACKUP_SCHEMA_VERSION);
    expect(exported.card_state).toHaveLength(1);
    expect(exported.review_logs).toHaveLength(1);

    const fresh = (await createTestDb()).db;
    const counts = await restoreReviewState(fresh, exported);
    expect(counts).toEqual({ cardState: 1, reviewLogs: 1, quizAttempts: 0, scheduleSlots: 0 });

    const states = await fresh.select().from(schema.cardState);
    expect(states).toHaveLength(1);
    expect(states[0].cardId).toBe('k1');
    expect(states[0].reps).toBe(4);
    expect(states[0].fsrs).toEqual({ stability: 12.5 });
  });

  it('daha yeni şema sürümünü reddeder (unsupported_version)', async () => {
    const exported = await exportReviewState(db, T0);
    await expect(
      restoreReviewState(db, { ...exported, schema_version: BACKUP_SCHEMA_VERSION + 1 }),
    ).rejects.toEqual(expect.objectContaining({ code: 'unsupported_version' } satisfies Partial<BackupError>));
  });

  it('son yedek zamanını sync_meta içinde saklar', async () => {
    expect(await lastBackupAt(db)).toBeNull();
    await setLastBackupAt(db, T0);
    expect((await lastBackupAt(db))?.getTime()).toBe(T0.getTime());
  });
});
