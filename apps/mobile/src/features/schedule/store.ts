/** Ders programı kayıtları (yalnızca telefonda; senkronlanmaz). */
import { eq } from 'drizzle-orm';

import * as schema from '@/db/schema';
import type { AnyDb } from '@/features/sync/apply';
import { uuid7 } from '@/lib/uuid7';

import type { Slot } from './slots';

export async function saveSlot(db: AnyDb, slot: Omit<Slot, 'id'> & { id?: string }): Promise<string> {
  const id = slot.id ?? uuid7();
  const values = {
    courseId: slot.courseId,
    weekday: slot.weekday,
    startMin: slot.startMin,
    endMin: slot.endMin,
  };
  await db
    .insert(schema.scheduleSlots)
    .values({ id, ...values })
    .onConflictDoUpdate({ target: schema.scheduleSlots.id, set: values });
  return id;
}

export async function deleteSlot(db: AnyDb, id: string): Promise<void> {
  await db.delete(schema.scheduleSlots).where(eq(schema.scheduleSlots.id, id));
}
