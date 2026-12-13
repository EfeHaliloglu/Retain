/**
 * Derse sor (S11, README §5.13): soru sunucuya gider (eşzamanlı), soru ve cevap yalnızca
 * telefonda (`ask_history`) tutulur. Bağlantı yokken önceki sorular okunur, yeni soru sorulamaz.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { unwrap, type Api } from '@/api/client';
import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';
import { uuid7 } from '@/lib/uuid7';

export type AskScope = { kind: 'session'; id: string } | { kind: 'course'; id: string };

const citationSchema = z.object({
  source_id: z.string(),
  session_id: z.string(),
  start_ms: z.number().nullable(),
});
export type AskCitation = z.infer<typeof citationSchema>;
const answerSchema = z.object({ answer_md: z.string(), found: z.boolean(), citations: z.array(citationSchema) });

export type AskEntry = {
  id: string;
  question: string;
  answerMd: string;
  citations: AskCitation[];
  askedAt: Date;
};

export async function askQuestion(
  api: Api,
  db: AnyDb,
  scope: AskScope,
  question: string,
  now = new Date(),
): Promise<AskEntry> {
  const q = question.trim();
  const res = await unwrap(
    api.POST('/v1/ask', {
      body: { question: q, ...(scope.kind === 'session' ? { session_id: scope.id } : { course_id: scope.id }) },
    }),
    answerSchema,
  );
  const entry: AskEntry = { id: uuid7(), question: q, answerMd: res.answer_md, citations: res.citations, askedAt: now };
  await db.insert(schema.askHistory).values({
    id: entry.id,
    sessionId: scope.kind === 'session' ? scope.id : null,
    courseId: scope.kind === 'course' ? scope.id : null,
    question: entry.question,
    answerMd: entry.answerMd,
    citations: entry.citations,
    askedAt: now,
  });
  return entry;
}

export async function loadHistory(db: AnyDb, scope: AskScope): Promise<AskEntry[]> {
  const where =
    scope.kind === 'session'
      ? eq(schema.askHistory.sessionId, scope.id)
      : and(eq(schema.askHistory.courseId, scope.id), isNull(schema.askHistory.sessionId));
  const rows = await db.select().from(schema.askHistory).where(where).orderBy(asc(schema.askHistory.askedAt));
  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    answerMd: r.answerMd,
    citations: z.array(citationSchema).catch([]).parse(r.citations),
    askedAt: r.askedAt,
  }));
}

export type AnswerPart = { kind: 'text'; text: string } | { kind: 'cite'; n: number; citation: AskCitation };

/**
 * Cevaptaki `[s014]` / `[2:s014]` atıflarını numaralı işaretlere böler (numara `citations`
 * sırasıyla, 1'den). Bilinmeyen atıf metinden düşer (sunucu zaten siler; eski kayıtlar için).
 */
export function splitAnswer(answerMd: string, citations: readonly AskCitation[]): AnswerPart[] {
  const index = new Map(citations.map((c, i) => [c.source_id, i]));
  const parts: AnswerPart[] = [];
  const re = /\s?\[((?:\d+:)?[sbn]\d+)\]/g;
  let last = 0;
  for (let m = re.exec(answerMd); m; m = re.exec(answerMd)) {
    if (m.index > last) parts.push({ kind: 'text', text: answerMd.slice(last, m.index) });
    const i = index.get(m[1]);
    if (i !== undefined) parts.push({ kind: 'cite', n: i + 1, citation: citations[i] });
    last = m.index + m[0].length;
  }
  if (last < answerMd.length) parts.push({ kind: 'text', text: answerMd.slice(last) });
  return parts;
}
