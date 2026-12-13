import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';
import { createLocalCourse } from '@/features/upload/enqueue';

import { deleteSlot, saveSlot } from './store';

test('ders saati eklenir, düzenlenir, silinir', async () => {
  const db = createTestDb().db as unknown as AnyDb;
  const courseId = await createLocalCourse(db, { title: 'Fizik 1', defaultLang: 'tr' });
  const id = await saveSlot(db, { courseId, weekday: 1, startMin: 540, endMin: 650 });
  await saveSlot(db, { id, courseId, weekday: 3, startMin: 540, endMin: 650 });
  const rows = await db.select().from(schema.scheduleSlots);
  expect(rows).toHaveLength(1);
  expect(rows[0].weekday).toBe(3);
  await deleteSlot(db, id);
  expect(await db.select().from(schema.scheduleSlots)).toHaveLength(0);
});
