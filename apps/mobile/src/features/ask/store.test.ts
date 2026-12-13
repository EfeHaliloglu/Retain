import { createApi } from '@/api/client';
import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';

import { askQuestion, loadHistory, splitAnswer, type AskCitation } from './store';

const cite = (id: string, ms: number | null = 6000): AskCitation => ({ source_id: id, session_id: 's1', start_ms: ms });

test('atıflar numaralı işaretlere bölünür; bilinmeyen düşer', () => {
  const parts = splitAnswer('Kütle temel [s001]. Zaman da [2:s003][s999] öyle [s001].', [cite('s001'), cite('2:s003')]);
  expect(parts).toEqual([
    { kind: 'text', text: 'Kütle temel' },
    { kind: 'cite', n: 1, citation: cite('s001') },
    { kind: 'text', text: '. Zaman da' },
    { kind: 'cite', n: 2, citation: cite('2:s003') },
    { kind: 'text', text: ' öyle' },
    { kind: 'cite', n: 1, citation: cite('s001') },
    { kind: 'text', text: '.' },
  ]);
  expect(splitAnswer('Bu kayıtlarda geçmiyor.', [])).toEqual([{ kind: 'text', text: 'Bu kayıtlarda geçmiyor.' }]);
});

test('soru sorulur, geçmiş kapsamına göre ayrı tutulur', async () => {
  const db = createTestDb().db as unknown as AnyDb;
  const T = new Date('2026-12-14T09:00:00Z');
  await db.insert(schema.courses).values({ id: 'c1', title: 'Fizik', defaultLang: 'tr', createdAt: T, updatedAt: T });
  await db.insert(schema.sessions).values({
    id: 's1',
    courseId: 'c1',
    mode: 'lecture',
    status: 'ready',
    sourceLang: 'tr',
    cardLangMode: 'same',
    createdAt: T,
    updatedAt: T,
  });
  const bodies: unknown[] = [];
  const fetch = jest.fn(async (input: RequestInfo | URL) => {
    bodies.push(JSON.parse(await (input as Request).text()));
    return new Response(JSON.stringify({ answer_md: 'Kilogram [s002].', found: true, citations: [cite('s002')] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  const api = createApi({ baseUrl: 'http://srv', token: 'tok_0123456789abcdefghijklmn' }, { fetch });

  await askQuestion(api, db, { kind: 'session', id: 's1' }, '  Kilogram nedir? ', T);
  await askQuestion(api, db, { kind: 'course', id: 'c1' }, 'Birimler?', new Date(T.getTime() + 1000));
  expect(bodies).toEqual([
    { question: 'Kilogram nedir?', session_id: 's1' },
    { question: 'Birimler?', course_id: 'c1' },
  ]);
  const session = await loadHistory(db, { kind: 'session', id: 's1' });
  const course = await loadHistory(db, { kind: 'course', id: 'c1' });
  expect(session.map((e) => e.question)).toEqual(['Kilogram nedir?']);
  expect(course.map((e) => e.question)).toEqual(['Birimler?']);
  expect(session[0].citations).toEqual([cite('s002')]);
});
