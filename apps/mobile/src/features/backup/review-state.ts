/**
 * Tekrar geçmişi yedeği (S12, Faz 9.3): telefonda yalnızca yerel duran FSRS tekrar durumu
 * (`card_state`), geçmişi (`review_logs`), test denemeleri (`quiz_attempts`) ve ders programını
 * (`schedule_slots`) kendi sunucuna yedekler ve geri yükler.
 *
 * Geri yüklemede `schema_version` kontrol edilir: daha yeni bir uygulama sürümünün yedeği
 * eski sürüme yazılarak veri bozulması engellenir.
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { unwrap, type Api } from '@/api/client';
import { atomic } from '@/db/atomic';
import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';

export const BACKUP_SCHEMA_VERSION = 1;
export const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const LAST_BACKUP_KEY = 'last_backup_at';

export class BackupError extends Error {
  constructor(readonly code: 'unsupported_version' | 'invalid_payload') {
    super(code);
    this.name = 'BackupError';
  }
}

const cardStateRow = z.object({
  cardId: z.string(),
  due: z.number(),
  state: z.number().int(),
  reps: z.number().int(),
  lapses: z.number().int(),
  lastReview: z.number().nullable(),
  fsrs: z.record(z.string(), z.unknown()),
  deletedAt: z.number().nullable(),
});

const reviewLogRow = z.object({
  id: z.string(),
  cardId: z.string(),
  rating: z.number().int(),
  state: z.number().int(),
  reviewedAt: z.number(),
  fsrs: z.record(z.string(), z.unknown()),
});

const quizAttemptRow = z.object({
  id: z.string(),
  sessionId: z.string(),
  itemId: z.string(),
  chosen: z.string(),
  correct: z.boolean(),
  answeredAt: z.number(),
});

const scheduleSlotRow = z.object({
  id: z.string(),
  courseId: z.string(),
  weekday: z.number().int().min(1).max(7),
  startMin: z.number().int().min(0),
  endMin: z.number().int().min(0),
  remind: z.boolean(),
});

const backupEnvelopeSchema = z.object({
  schema_version: z.number().int().min(1),
  exported_at: z.string(),
  card_state: z.array(cardStateRow).default([]),
  review_logs: z.array(reviewLogRow).default([]),
  quiz_attempts: z.array(quizAttemptRow).default([]),
  schedule_slots: z.array(scheduleSlotRow).default([]),
});

export type ReviewStatePayload = z.infer<typeof backupEnvelopeSchema>;

export type RestoreCounts = {
  cardState: number;
  reviewLogs: number;
  quizAttempts: number;
  scheduleSlots: number;
};

const putMetaSchema = z.object({
  schema_version: z.number().int(),
  exported_at: z.string(),
  saved_at: z.string(),
  device_id: z.string(),
  counts: z.object({
    card_state: z.number().int(),
    review_logs: z.number().int(),
    quiz_attempts: z.number().int(),
    schedule_slots: z.number().int(),
  }),
});

const getBackupSchema = z.object({
  schema_version: z.number().int(),
  exported_at: z.string(),
  saved_at: z.string(),
  device_id: z.string(),
  card_state: z.array(z.record(z.string(), z.unknown())).optional(),
  review_logs: z.array(z.record(z.string(), z.unknown())).optional(),
  quiz_attempts: z.array(z.record(z.string(), z.unknown())).optional(),
  schedule_slots: z.array(z.record(z.string(), z.unknown())).optional(),
});

export async function exportReviewState(db: AnyDb, now = new Date()): Promise<ReviewStatePayload> {
  const [cs, logs, attempts, slots] = await Promise.all([
    db.select().from(schema.cardState),
    db.select().from(schema.reviewLogs),
    db.select().from(schema.quizAttempts),
    db.select().from(schema.scheduleSlots),
  ]);
  return {
    schema_version: BACKUP_SCHEMA_VERSION,
    exported_at: now.toISOString(),
    card_state: cs.map((r) => ({
      cardId: r.cardId,
      due: r.due.getTime(),
      state: r.state,
      reps: r.reps,
      lapses: r.lapses,
      lastReview: r.lastReview ? r.lastReview.getTime() : null,
      fsrs: r.fsrs,
      deletedAt: r.deletedAt ? r.deletedAt.getTime() : null,
    })),
    review_logs: logs.map((r) => ({
      id: r.id,
      cardId: r.cardId,
      rating: r.rating,
      state: r.state,
      reviewedAt: r.reviewedAt.getTime(),
      fsrs: r.fsrs,
    })),
    quiz_attempts: attempts.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      itemId: r.itemId,
      chosen: r.chosen,
      correct: r.correct,
      answeredAt: r.answeredAt.getTime(),
    })),
    schedule_slots: slots.map((r) => ({
      id: r.id,
      courseId: r.courseId,
      weekday: r.weekday,
      startMin: r.startMin,
      endMin: r.endMin,
      remind: r.remind,
    })),
  };
}

export async function restoreReviewState(db: AnyDb, raw: unknown): Promise<RestoreCounts> {
  const versionOnly = z.object({ schema_version: z.number().int().min(1) }).safeParse(raw);
  if (!versionOnly.success) throw new BackupError('invalid_payload');
  if (versionOnly.data.schema_version > BACKUP_SCHEMA_VERSION) {
    throw new BackupError('unsupported_version');
  }
  const parsed = backupEnvelopeSchema.safeParse(raw);
  if (!parsed.success) throw new BackupError('invalid_payload');
  const data = parsed.data;

  // Yabancı anahtarlar için mevcut oturum ve ders kimliklerini kontrol et (eski/silinmiş oturumlar atlanır).
  const [sessions, courses] = await Promise.all([
    db.select({ id: schema.sessions.id }).from(schema.sessions),
    db.select({ id: schema.courses.id }).from(schema.courses),
  ]);
  const sessionIds = new Set(sessions.map((s) => s.id));
  const courseIds = new Set(courses.map((c) => c.id));

  let attemptsRestored = 0;
  let slotsRestored = 0;

  await atomic(db, async (tx) => {
    for (const r of data.card_state) {
      const values = {
        due: new Date(r.due),
        state: r.state,
        reps: r.reps,
        lapses: r.lapses,
        lastReview: r.lastReview !== null ? new Date(r.lastReview) : null,
        fsrs: r.fsrs,
        deletedAt: r.deletedAt !== null ? new Date(r.deletedAt) : null,
      };
      await tx
        .insert(schema.cardState)
        .values({ cardId: r.cardId, ...values })
        .onConflictDoUpdate({ target: schema.cardState.cardId, set: values });
    }
    for (const r of data.review_logs) {
      await tx
        .insert(schema.reviewLogs)
        .values({
          id: r.id,
          cardId: r.cardId,
          rating: r.rating,
          state: r.state,
          reviewedAt: new Date(r.reviewedAt),
          fsrs: r.fsrs,
        })
        .onConflictDoNothing();
    }
    for (const r of data.quiz_attempts) {
      if (!sessionIds.has(r.sessionId)) continue;
      await tx
        .insert(schema.quizAttempts)
        .values({
          id: r.id,
          sessionId: r.sessionId,
          itemId: r.itemId,
          chosen: r.chosen,
          correct: r.correct,
          answeredAt: new Date(r.answeredAt),
        })
        .onConflictDoNothing();
      attemptsRestored += 1;
    }
    for (const r of data.schedule_slots) {
      if (!courseIds.has(r.courseId)) continue;
      const values = {
        courseId: r.courseId,
        weekday: r.weekday,
        startMin: r.startMin,
        endMin: r.endMin,
        remind: r.remind,
      };
      await tx
        .insert(schema.scheduleSlots)
        .values({ id: r.id, ...values })
        .onConflictDoUpdate({ target: schema.scheduleSlots.id, set: values });
      slotsRestored += 1;
    }
  });

  return {
    cardState: data.card_state.length,
    reviewLogs: data.review_logs.length,
    quizAttempts: attemptsRestored,
    scheduleSlots: slotsRestored,
  };
}

export async function lastBackupAt(db: AnyDb): Promise<Date | null> {
  const [row] = await db
    .select({ value: schema.syncMeta.value })
    .from(schema.syncMeta)
    .where(eq(schema.syncMeta.key, LAST_BACKUP_KEY));
  if (!row) return null;
  const ms = Number(row.value);
  return Number.isFinite(ms) ? new Date(ms) : null;
}

export async function setLastBackupAt(db: AnyDb, at: Date): Promise<void> {
  const value = String(at.getTime());
  await db
    .insert(schema.syncMeta)
    .values({ key: LAST_BACKUP_KEY, value })
    .onConflictDoUpdate({ target: schema.syncMeta.key, set: { value } });
}

export async function backupNow(api: Api, db: AnyDb, now = new Date()) {
  const payload = await exportReviewState(db, now);
  const meta = await unwrap(api.PUT('/v1/backup/review-state', { body: payload }), putMetaSchema);
  await setLastBackupAt(db, now);
  return meta;
}

export async function restoreFromServer(api: Api, db: AnyDb): Promise<RestoreCounts> {
  const raw = await unwrap(api.GET('/v1/backup/review-state'), getBackupSchema);
  return restoreReviewState(db, raw);
}

/** Günlük otomatik yedek (S12): son yedekten 24 saat geçtiyse ve veri varsa sessizce yedekler. */
export async function maybeAutoBackup(api: Api, db: AnyDb, now = new Date()): Promise<boolean> {
  const last = await lastBackupAt(db);
  if (last && now.getTime() - last.getTime() < AUTO_BACKUP_INTERVAL_MS) return false;
  const payload = await exportReviewState(db, now);
  if (payload.card_state.length === 0 && payload.review_logs.length === 0) return false;
  await unwrap(api.PUT('/v1/backup/review-state', { body: payload }), putMetaSchema);
  await setLastBackupAt(db, now);
  return true;
}
