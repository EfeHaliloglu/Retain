/**
 * Kart düzenleme (S3, README §8.5 "Kartlar"): ön, arka ve ek alanı; "Yeniden yaz: daha basit /
 * daha zor" önerisi; `needs_review` kartta onay; silme; çakışmada iki sürümden seçim.
 * Kaydetme çevrimdışı çalışır (outbox); yeniden yazma sunucu ister.
 */
import { eq } from 'drizzle-orm';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isApiError } from '@/api/errors';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button, Slab } from '@/design/components';
import { Body, BodyStrong, Caption, CardFront, Display, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, measure, radius, space, touch } from '@/design/tokens';
import { localDb, syncInBackground } from '@/features/background';
import {
  conflictFor,
  deleteCard,
  editCard,
  resolveConflict,
  rewriteCard,
  type CardFields,
  type Conflict,
  type RewriteDirection,
} from '@/features/cards/edit';
import { cardFaces, plain } from '@/features/study/faces';
import { strings } from '@/i18n';
import { createLogger } from '@/lib/logger';
import { useConnection } from '@/state/connection';

const t = strings.card;
const log = createLogger('card-screen');

type Row = typeof schema.cards.$inferSelect;
type Loaded = { card: Row | null; conflict: Conflict | null };

async function load(id: string): Promise<Loaded> {
  const [card] = await localDb.select().from(schema.cards).where(eq(schema.cards.id, id));
  if (!card || card.status === 'deleted') return { card: null, conflict: null };
  return { card, conflict: await conflictFor(localDb, id) };
}

export function CardScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const live = useLive<Loaded>(['cards', 'outbox'], () => load(id), [id], { card: null, conflict: null });
  const { card, conflict } = live.data;
  const scroll = useRef<ScrollViewInstance>(null);

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <UI tone="accent">{t.back}</UI>
        </Pressable>
        <Display shrink>{t.title}</Display>
        {live.loaded && !card && <Body tone="muted">{t.notFound}</Body>}
        {conflict && <ConflictView conflict={conflict} />}
        {card && !conflict && (
          <Editor
            key={`${card.id}:${card.version}`}
            card={card}
            onReveal={() => scroll.current?.scrollToEnd({ animated: true })}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Editor({ card, onReveal }: { card: Row; onReveal: () => void }) {
  const { fontScale } = useWindowDimensions();
  const [fields, setFields] = useState<CardFields>({ front: card.front, back: card.back, extra: card.extra });
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const cloze = card.type === 'cloze';
  const dirty = fields.front !== card.front || fields.back !== card.back || (fields.extra ?? '') !== (card.extra ?? '');

  async function save(extra: { status?: 'active' } = {}) {
    if (!fields.front.trim() || !fields.back.trim()) return setProblem(t.emptyFace);
    if (cloze && !/\{\{c1::.+?\}\}/.test(fields.front)) return setProblem(t.clozeNeedsGap);
    setSaving(true);
    try {
      await editCard(localDb, card.id, { ...fields, ...extra });
      void syncInBackground();
      router.back();
    } catch (e) {
      log.warn('kart kaydedilemedi', e);
      setProblem(t.rewriteFailed);
      setSaving(false);
    }
  }

  function remove() {
    Alert.alert(t.removeTitle, t.removeBody, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.removeConfirm,
        style: 'destructive',
        onPress: async () => {
          await deleteCard(localDb, card.id);
          void syncInBackground();
          router.back();
        },
      },
    ]);
  }

  const input = forFontScale(type.body, fontScale);
  return (
    <View style={styles.section}>
      {card.status === 'needs_review' && (
        <Slab>
          <Body>{t.review}</Body>
          <Button label={t.approve} onPress={() => save({ status: 'active' })} disabled={saving} />
        </Slab>
      )}

      <Field label={t.front}>
        <TextInput
          accessibilityLabel={t.front}
          value={fields.front}
          onChangeText={(front) => setFields((f) => ({ ...f, front }))}
          multiline
          maxLength={2000}
          textAlignVertical="top"
          style={[styles.input, input]}
        />
        {cloze && <Caption tone="muted">{t.clozeHint}</Caption>}
      </Field>
      <Field label={t.backFace}>
        <TextInput
          accessibilityLabel={t.backFace}
          value={fields.back}
          onChangeText={(back) => setFields((f) => ({ ...f, back }))}
          multiline
          maxLength={4000}
          textAlignVertical="top"
          style={[styles.input, input]}
        />
      </Field>
      <Field label={t.extra}>
        <TextInput
          accessibilityLabel={t.extra}
          value={fields.extra ?? ''}
          onChangeText={(extra) => setFields((f) => ({ ...f, extra }))}
          multiline
          maxLength={4000}
          textAlignVertical="top"
          style={[styles.input, input]}
        />
      </Field>

      {problem && <Caption tone="error">{problem}</Caption>}
      <View style={styles.row}>
        <Button label={t.save} primary onPress={() => save()} disabled={!dirty} busy={saving} />
        <Button label={t.cancel} onPress={() => router.back()} />
      </View>

      <Rewrite cardId={card.id} onUse={(p) => setFields(p)} onReveal={onReveal} />

      <Pressable
        accessibilityRole="button"
        onPress={remove}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      >
        <UI tone="error">{t.remove}</UI>
      </Pressable>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Caption tone="muted">{label}</Caption>
      {children}
    </View>
  );
}

type RewriteState =
  | { kind: 'idle' }
  | { kind: 'busy'; direction: RewriteDirection }
  | { kind: 'proposal'; fields: CardFields }
  | { kind: 'error'; message: string };

function Rewrite({
  cardId,
  onUse,
  onReveal,
}: {
  cardId: string;
  onUse: (f: CardFields) => void;
  /** Öneri ekranın altında kalmasın. */
  onReveal: () => void;
}) {
  const [state, setState] = useState<RewriteState>({ kind: 'idle' });

  async function ask(direction: RewriteDirection) {
    const api = useConnection.getState().api;
    if (!api) return setState({ kind: 'error', message: t.rewriteOffline });
    setState({ kind: 'busy', direction });
    try {
      setState({ kind: 'proposal', fields: await rewriteCard(api, cardId, direction) });
      requestAnimationFrame(onReveal);
    } catch (e) {
      log.warn('yeniden yazma', e);
      const message = !isApiError(e)
        ? t.rewriteFailed
        : e.kind === 'network' || e.kind === 'timeout'
          ? t.rewriteOffline
          : e.status === 402
            ? t.rewriteBudget
            : t.rewriteFailed;
      setState({ kind: 'error', message });
    }
  }

  const busy = state.kind === 'busy' ? state.direction : null;
  return (
    <View style={styles.section}>
      <BodyStrong>{t.rewrite}</BodyStrong>
      <View style={styles.row}>
        <Button label={t.simpler} onPress={() => ask('simpler')} busy={busy === 'simpler'} disabled={!!busy} />
        <Button label={t.harder} onPress={() => ask('harder')} busy={busy === 'harder'} disabled={!!busy} />
      </View>
      {state.kind === 'error' && <Caption tone="error">{state.message}</Caption>}
      {state.kind === 'proposal' && (
        <Slab>
          <Caption tone="muted">{t.proposal}</Caption>
          <Faces fields={state.fields} />
          <View style={styles.row}>
            <Button
              label={t.useProposal}
              primary
              onPress={() => {
                onUse(state.fields);
                setState({ kind: 'idle' });
              }}
            />
            <Button label={t.cancel} onPress={() => setState({ kind: 'idle' })} />
          </View>
        </Slab>
      )}
    </View>
  );
}

function Faces({ fields, type: cardType = 'basic' }: { fields: CardFields; type?: string }) {
  const faces = cardFaces({ type: cardType, front: fields.front, back: fields.back });
  return (
    <>
      <CardFront>{plain(faces.front)}</CardFront>
      <Body tone="muted">{plain(faces.back)}</Body>
      {!!fields.extra && <Caption tone="muted">{fields.extra}</Caption>}
    </>
  );
}

function ConflictView({ conflict }: { conflict: Conflict }) {
  // Seçimden sonra çakışma kalkar ve bu görünüm kapanır; `busy` sıfırlanmaya gerek kalmaz.
  const [busy, setBusy] = useState(false);

  async function keep(which: 'mine' | 'theirs') {
    setBusy(true);
    await resolveConflict(localDb, conflict.cardId, which);
    if (which === 'mine') void syncInBackground();
  }

  return (
    <View style={styles.section}>
      <BodyStrong>{t.conflictTitle}</BodyStrong>
      <Body tone="muted">{t.conflictBody}</Body>
      <Slab style={styles.mine}>
        <Caption tone="attention">{t.mine}</Caption>
        <Faces fields={conflict.mine} type={conflict.theirs.type} />
      </Slab>
      <Slab>
        <Caption tone="muted">{t.theirs}</Caption>
        <Faces fields={conflict.theirs} type={conflict.theirs.type} />
      </Slab>
      <View style={styles.row}>
        <Button label={t.keepMine} primary onPress={() => keep('mine')} disabled={busy} />
        <Button label={t.keepTheirs} onPress={() => keep('theirs')} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: {
    paddingHorizontal: space.lg,
    gap: space.xl,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  back: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: space.lg },
  pressed: { opacity: 0.7 },
  section: { gap: space.md },
  field: { gap: space.sm },
  input: {
    color: color.chalk,
    minHeight: touch.min * 2,
    padding: space.md,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  link: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  mine: { borderLeftWidth: 3, borderLeftColor: color.lamp },
});
