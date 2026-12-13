/**
 * Kart düzenleme ve silme (S3, README §6.5). Değişiklik önce telefona yazılır, sonra `outbox`'a;
 * bağlantı gelince senkrondan önce sunucuya gider. Kart başına tek outbox satırı vardır
 * (`card:<id>`): art arda düzenlemeler birleşir ve ilk düzenlemenin `baseVersion`'ı korunur.
 *
 * `409`'da sunucudaki kart satıra `conflict` olarak yazılır ve satır kullanıcı seçene kadar
 * bekler: "benimki" güncel sürümle yeniden gönderir, "sunucudaki" yerel düzenlemeyi atar.
 */
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { unwrap, type Api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { cardSchema, type SyncPage } from '@/api/schemas';
import * as schema from '@/db/schema';
import { upsertCards, type AnyDb } from '@/features/sync/apply';
import { createLogger } from '@/lib/logger';

const log = createLogger('card-edit');

type ServerCard = SyncPage['cards'][number];
export type CardFields = { front: string; back: string; extra: string | null };
export type CardPatch = Partial<CardFields> & { status?: 'active' | 'needs_review' };

type EditPayload = { cardId: string; baseVersion: number; patch: CardPatch; conflict?: ServerCard };
type DeletePayload = { cardId: string };

const outboxId = (cardId: string) => `card:${cardId}`;

async function cardRow(db: AnyDb, cardId: string) {
  const [row] = await db.select().from(schema.cards).where(eq(schema.cards.id, cardId));
  return row;
}

async function outboxRow(db: AnyDb, cardId: string) {
  const [row] = await db.select().from(schema.outbox).where(eq(schema.outbox.id, outboxId(cardId)));
  return row;
}

function clean(patch: CardPatch): CardPatch {
  const out: CardPatch = { ...patch };
  if (out.front !== undefined) out.front = out.front.trim();
  if (out.back !== undefined) out.back = out.back.trim();
  if (out.extra !== undefined) out.extra = out.extra?.trim() ? out.extra.trim() : null;
  return out;
}

/** Kartı yerelde değiştirir ve gönderilmek üzere sıraya koyar. */
export async function editCard(db: AnyDb, cardId: string, patch: CardPatch, now = new Date()): Promise<void> {
  const card = await cardRow(db, cardId);
  if (!card || card.status === 'deleted') throw new Error('kart yok');
  const p = clean(patch);
  if (p.front === '' || p.back === '') throw new Error('ön ve arka yüz boş olamaz');
  const touched = p.front !== undefined || p.back !== undefined;
  const status = p.status ?? (touched && card.status === 'needs_review' ? 'active' : card.status);
  const prev = await outboxRow(db, cardId);
  const prevEdit = prev?.kind === 'card_edit' ? (prev.payload as EditPayload) : null;
  const payload: EditPayload = {
    cardId,
    baseVersion: prevEdit?.baseVersion ?? card.version,
    patch: { ...prevEdit?.patch, ...p },
    ...(prevEdit?.conflict ? { conflict: prevEdit.conflict } : {}),
  };
  await db.transaction(async (tx) => {
    await tx
      .update(schema.cards)
      .set({
        ...(p.front !== undefined && { front: p.front }),
        ...(p.back !== undefined && { back: p.back }),
        ...(p.extra !== undefined && { extra: p.extra }),
        status,
        localEditPending: true,
      })
      .where(eq(schema.cards.id, cardId));
    await tx
      .insert(schema.outbox)
      .values({ id: outboxId(cardId), kind: 'card_edit', payload, createdAt: now, attempts: 0 })
      .onConflictDoUpdate({ target: schema.outbox.id, set: { kind: 'card_edit', payload, attempts: 0 } });
  });
}

/** Kartı yerelde siler (çalışma kuyruğundan düşer) ve silmeyi sıraya koyar. Tekrar durumu
 * (`card_state`) silinmez: sunucudan geri gelirse kaldığı yerden sürer. */
export async function deleteCard(db: AnyDb, cardId: string, now = new Date()): Promise<void> {
  const payload: DeletePayload = { cardId };
  await db.transaction(async (tx) => {
    await tx
      .update(schema.cards)
      .set({ status: 'deleted', localEditPending: true })
      .where(eq(schema.cards.id, cardId));
    await tx
      .insert(schema.outbox)
      .values({ id: outboxId(cardId), kind: 'card_delete', payload, createdAt: now, attempts: 0 })
      .onConflictDoUpdate({ target: schema.outbox.id, set: { kind: 'card_delete', payload, attempts: 0 } });
  });
}

/** Sunucunun kabul ettiği kartı yazar ve satırı kapatır. */
async function settle(db: AnyDb, cardId: string, server: ServerCard | null): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(schema.outbox).where(eq(schema.outbox.id, outboxId(cardId)));
    await tx.update(schema.cards).set({ localEditPending: false }).where(eq(schema.cards.id, cardId));
  });
  if (server) await upsertCards(db, [server]);
}

export type PushResult = { sent: number; conflicts: number; offline: boolean };

/** Bekleyen değişiklikleri sırayla gönderir. Ağ hatasında durur (sıra korunur); `409`'da satır
 * çakışma olarak bekler; `404`'te kart sunucuda yok demektir, satır kapanır. */
export async function pushOutbox(api: Api, db: AnyDb): Promise<PushResult> {
  const rows = await db.select().from(schema.outbox).orderBy(asc(schema.outbox.createdAt));
  const result: PushResult = { sent: 0, conflicts: 0, offline: false };
  for (const row of rows) {
    if (row.kind !== 'card_edit' && row.kind !== 'card_delete') continue;
    const { cardId } = row.payload as DeletePayload;
    const edit = row.kind === 'card_edit' ? (row.payload as EditPayload) : null;
    if (edit?.conflict) {
      result.conflicts++;
      continue;
    }
    try {
      if (edit) {
        const server = await unwrap(
          api.PATCH('/v1/cards/{card_id}', {
            params: { path: { card_id: cardId } },
            body: { ...edit.patch, base_version: edit.baseVersion },
          }),
          cardSchema,
        );
        await settle(db, cardId, server);
      } else {
        await unwrap(api.DELETE('/v1/cards/{card_id}', { params: { path: { card_id: cardId } } }));
        await settle(db, cardId, null);
      }
      result.sent++;
    } catch (e) {
      if (isApiError(e) && e.status === 409 && edit) {
        const current = cardSchema.safeParse((e.body as { current?: unknown } | undefined)?.current);
        if (current.success) {
          const payload: EditPayload = { ...edit, conflict: current.data };
          await db.update(schema.outbox).set({ payload }).where(eq(schema.outbox.id, row.id));
          result.conflicts++;
          continue;
        }
      }
      if (isApiError(e) && e.status === 404) {
        await settle(db, cardId, null);
        continue;
      }
      await db
        .update(schema.outbox)
        .set({ attempts: row.attempts + 1 })
        .where(eq(schema.outbox.id, row.id));
      if (!isApiError(e) || e.retryable) {
        result.offline = true;
        break;
      }
      // Sunucu kalıcı olarak reddetti (ör. 422): yerel hal kalır, satır kapanır; döngü sürmez.
      log.warn(`kart değişikliği reddedildi: ${cardId}`, e);
      await settle(db, cardId, null);
    }
  }
  return result;
}

export type Conflict = { cardId: string; mine: CardFields; theirs: ServerCard };

/** Kullanıcı seçimi bekleyen çakışma (yoksa null). */
export async function conflictFor(db: AnyDb, cardId: string): Promise<Conflict | null> {
  const row = await outboxRow(db, cardId);
  const edit = row?.kind === 'card_edit' ? (row.payload as EditPayload) : null;
  if (!edit?.conflict) return null;
  const card = await cardRow(db, cardId);
  if (!card) return null;
  return { cardId, mine: { front: card.front, back: card.back, extra: card.extra }, theirs: edit.conflict };
}

/** "Benimki": sunucudaki sürümün üstüne yazmak için yeniden sıraya koyar. "Sunucudaki": yerel
 * düzenleme atılır, sunucudaki kart yazılır. */
export async function resolveConflict(db: AnyDb, cardId: string, keep: 'mine' | 'theirs'): Promise<void> {
  const row = await outboxRow(db, cardId);
  const edit = row?.kind === 'card_edit' ? (row.payload as EditPayload) : null;
  if (!edit?.conflict) return;
  if (keep === 'theirs') {
    await settle(db, cardId, edit.conflict);
    return;
  }
  const payload: EditPayload = { cardId, baseVersion: edit.conflict.version, patch: edit.patch };
  await db.update(schema.outbox).set({ payload, attempts: 0 }).where(eq(schema.outbox.id, outboxId(cardId)));
}

export type RewriteDirection = 'simpler' | 'harder';

/** "Yeniden yaz" önerisi; kaydetmez (kabul edilirse `editCard` ile gider). */
export function rewriteCard(api: Api, cardId: string, direction: RewriteDirection): Promise<CardFields> {
  return unwrap(
    api.POST('/v1/cards/{card_id}/rewrite', { params: { path: { card_id: cardId } }, body: { direction } }),
    z.object({ front: z.string(), back: z.string(), extra: z.string().nullable() }),
  );
}
