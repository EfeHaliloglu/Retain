/**
 * Dışa aktarılacak verinin telefondaki veritabanından okunması (Faz 7.9). Kapsam bütün dersler ya
 * da tek ders. Kartlardan yalnızca çalışılabilir olanlar (`active`, `needs_review`) gider;
 * silinmiş ya da reddedilmiş kart ve özeti olmayan boş oturum gitmez.
 */
import { asc, eq, inArray, sql } from 'drizzle-orm';

import * as schema from '@/db/schema';
import { readChapters, readFormulas, readMeeting, readSourced } from '@/features/session/view';
import type { AnyDb } from '@/features/sync/apply';

import type { ExportCard, ExportSession } from './format';

export type ExportScope = { kind: 'all' } | { kind: 'course'; id: string };

const STUDYABLE = ['active', 'needs_review'];
const at = sql<number>`coalesce(${schema.sessions.recordedAt}, ${schema.sessions.createdAt})`;

/** Ders adına, sonra kayıt zamanına göre; dersiz oturumlar sonda. */
const order = [sql`${schema.courses.title} is null`, asc(schema.courses.title), asc(at)] as const;

export async function loadExportCards(db: AnyDb, scope: ExportScope): Promise<ExportCard[]> {
  const where = [inArray(schema.cards.status, STUDYABLE)];
  if (scope.kind === 'course') where.push(eq(schema.sessions.courseId, scope.id));
  const rows = await db
    .select({
      id: schema.cards.id,
      type: schema.cards.type,
      front: schema.cards.front,
      back: schema.cards.back,
      extra: schema.cards.extra,
      courseTitle: schema.courses.title,
      sessionTitle: schema.sessions.title,
      at,
    })
    .from(schema.cards)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.cards.sessionId))
    .leftJoin(schema.courses, eq(schema.courses.id, schema.sessions.courseId))
    .where(sql.join(where, sql` and `))
    .orderBy(...order, asc(schema.cards.id));
  return rows.map((r) => ({ ...r, at: Number(r.at) }));
}

export async function loadExportSessions(db: AnyDb, scope: ExportScope): Promise<ExportSession[]> {
  const sessions = await db
    .select({
      id: schema.sessions.id,
      title: schema.sessions.title,
      courseTitle: schema.courses.title,
      at,
      summary: schema.summaries,
    })
    .from(schema.sessions)
    .leftJoin(schema.courses, eq(schema.courses.id, schema.sessions.courseId))
    .leftJoin(schema.summaries, eq(schema.summaries.sessionId, schema.sessions.id))
    .where(scope.kind === 'course' ? eq(schema.sessions.courseId, scope.id) : undefined)
    .orderBy(...order);
  const ids = sessions.map((s) => s.id);
  if (!ids.length) return [];

  const concepts = await db
    .select()
    .from(schema.concepts)
    .where(inArray(schema.concepts.sessionId, ids))
    .orderBy(asc(schema.concepts.sessionId), asc(schema.concepts.id));
  const cards = await db
    .select()
    .from(schema.cards)
    .where(sql`${inArray(schema.cards.sessionId, ids)} and ${inArray(schema.cards.status, STUDYABLE)}`)
    .orderBy(asc(schema.cards.id));
  const group = <T extends { sessionId: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r.sessionId, [...(m.get(r.sessionId) ?? []), r]);
    return m;
  };
  const conceptsBy = group(concepts);
  const cardsBy = group(cards);

  return sessions
    .map((s) => ({
      id: s.id,
      title: s.summary?.title || s.title,
      courseTitle: s.courseTitle,
      at: Number(s.at),
      tldr: s.summary?.tldr ?? null,
      chapters: s.summary ? readChapters(s.summary.chapters) : [],
      keyPoints: s.summary ? readSourced(s.summary.keyPoints) : [],
      formulas: s.summary ? readFormulas(s.summary.formulas) : [],
      meeting: s.summary ? readMeeting(s.summary.meeting) : null,
      concepts: (conceptsBy.get(s.id) ?? []).map((c) => ({
        term: c.term,
        definition: c.definition,
        example: c.example,
      })),
      cards: (cardsBy.get(s.id) ?? []).map((c) => ({ type: c.type, front: c.front, back: c.back, extra: c.extra })),
    }))
    .filter((s) => s.tldr || s.concepts.length || s.cards.length);
}
