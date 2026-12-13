/**
 * Mini test verisi (Faz 6.4–6.5): sorular telefondan okunur, cevaplar `quiz_attempts`'e yazılır
 * (internetsiz çalışır). "Yanlışları karta çevir" sunucuya gider (S4) ve dönen kartlar senkronu
 * beklemeden desteye yazılır.
 */
import { and, asc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';

import { unwrap, type Api } from '@/api/client';
import { cardSchema } from '@/api/schemas';
import * as schema from '@/db/schema';
import { upsertCards, type AnyDb } from '@/features/sync/apply';
import { uuid7 } from '@/lib/uuid7';

import type { Answer, QuizItem } from './answer';

/** Karma test (S5) en çok bu kadar soru. */
export const MIXED_LIMIT = 15;

export async function loadQuiz(
  db: AnyDb,
  scope: { kind: 'session'; id: string } | { kind: 'course'; id: string },
  rand: () => number = Math.random,
): Promise<QuizItem[]> {
  const cols = {
    id: schema.quizItems.id,
    sessionId: schema.quizItems.sessionId,
    type: schema.quizItems.type,
    prompt: schema.quizItems.prompt,
    options: schema.quizItems.options,
    correctIndex: schema.quizItems.correctIndex,
    answerText: schema.quizItems.answerText,
    explanation: schema.quizItems.explanation,
  };
  const live = ne(schema.quizItems.status, 'deleted');
  if (scope.kind === 'session') {
    return db
      .select(cols)
      .from(schema.quizItems)
      .where(and(eq(schema.quizItems.sessionId, scope.id), live))
      .orderBy(asc(schema.quizItems.id));
  }
  const all: QuizItem[] = await db
    .select(cols)
    .from(schema.quizItems)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.quizItems.sessionId))
    .where(and(eq(schema.sessions.courseId, scope.id), live));
  // Fisher–Yates; sonra ilk MIXED_LIMIT soru.
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, MIXED_LIMIT);
}

export async function recordAttempt(db: AnyDb, item: QuizItem, answer: Answer, now = new Date()): Promise<void> {
  await db.insert(schema.quizAttempts).values({
    id: uuid7(),
    sessionId: item.sessionId,
    itemId: item.id,
    chosen: answer.chosen,
    correct: answer.correct,
    answeredAt: now,
  });
}

export async function mistakesToCards(api: Api, db: AnyDb, itemIds: readonly string[]): Promise<number> {
  const cards = await unwrap(
    api.POST('/v1/quiz/mistakes-to-cards', { body: { quiz_item_ids: [...itemIds] } }),
    z.array(cardSchema),
  );
  await upsertCards(db, cards);
  return cards.length;
}
