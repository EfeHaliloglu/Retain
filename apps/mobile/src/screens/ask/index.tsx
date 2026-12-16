/**
 * Derse sor (S11, README §8.5 "Sor", §8.7): bir oturuma ya da bütün derse soru. Üstte önceki
 * sorular ve cevaplar, altta soru alanı. Cevaptaki her atıf numaralıdır; altındaki düğmeler
 * oturumun dökümünü o anda açar, ses telefondaysa doğrudan dinletir (S2).
 */
import { eq } from 'drizzle-orm';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isApiError } from '@/api/errors';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button } from '@/design/components';
import { haptic } from '@/design/haptics';
import { Body, BodyStrong, Caption, Display, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, measure, radius, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { stopAudioClip } from '@/features/audio/player';
import { askQuestion, loadHistory, splitAnswer, type AskEntry, type AskScope } from '@/features/ask/store';
import { fill, formatClock, strings } from '@/i18n';
import { createLogger } from '@/lib/logger';
import { ListenButton } from '@/screens/shared/listen-button';
import { useConnection } from '@/state/connection';

const t = strings.ask;
const log = createLogger('ask');
const MAX_QUESTION = 500;

async function scopeLabel(scope: AskScope): Promise<string> {
  if (scope.kind === 'course') {
    const [c] = await localDb.select({ title: schema.courses.title }).from(schema.courses).where(eq(schema.courses.id, scope.id));
    return c?.title ?? '';
  }
  const [s] = await localDb.select({ title: schema.sessions.title }).from(schema.sessions).where(eq(schema.sessions.id, scope.id));
  return s?.title ?? '';
}

export function AskScreen({ scope }: { scope: AskScope }) {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const live = useLive(
    ['ask_history', 'sessions', 'courses'],
    async () => ({ label: await scopeLabel(scope), history: await loadHistory(localDb, scope) }),
    [scope.kind, scope.id],
    { label: '', history: [] as AskEntry[] },
  );
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const online = useConnection((s) => !!s.api);
  useEffect(() => () => stopAudioClip(), []);

  async function send() {
    const q = question.trim();
    if (q.length < 2 || busy) return;
    const api = useConnection.getState().api;
    if (!api) return setProblem(t.offline);
    setBusy(true);
    setProblem(null);
    try {
      await askQuestion(api, localDb, scope, q);
      setQuestion('');
    } catch (e) {
      log.warn('soru', e);
      haptic('error');
      setProblem(
        isApiError(e) && (e.kind === 'network' || e.kind === 'timeout')
          ? t.offline
          : isApiError(e) && e.status === 402
            ? t.budget
            : isApiError(e) && e.status === 409
              ? t.notReady
              : t.failed,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.lg }]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <UI tone="accent">{t.back}</UI>
        </Pressable>
        <View style={styles.title}>
          <Display shrink>{t.title}</Display>
          {!!live.data.label && <Caption tone="muted">{live.data.label}</Caption>}
        </View>
        {live.loaded && live.data.history.length === 0 && (
          <Body tone="muted">{scope.kind === 'course' ? t.emptyCourse : t.emptySession}</Body>
        )}
        {live.data.history.map((e) => (
          <Exchange key={e.id} entry={e} />
        ))}
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
        {!online && <Caption tone="muted">{t.offline}</Caption>}
        {problem && online && <Caption tone="error">{problem}</Caption>}
        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel={t.placeholder}
            value={question}
            onChangeText={setQuestion}
            placeholder={t.placeholder}
            placeholderTextColor={color.chalkMuted}
            multiline
            maxLength={MAX_QUESTION}
            editable={!busy}
            style={[styles.input, forFontScale(type.body, fontScale)]}
          />
          <Button
            label={t.send}
            primary
            onPress={send}
            busy={busy}
            disabled={!online || question.trim().length < 2}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Exchange({ entry }: { entry: AskEntry }) {
  const parts = splitAnswer(entry.answerMd, entry.citations);
  return (
    <View style={styles.exchange}>
      <BodyStrong>{entry.question}</BodyStrong>
      <Body selectable>
        {parts.map((p, i) =>
          p.kind === 'text' ? (
            p.text
          ) : (
            <Text key={i} style={styles.mark}>{` [${p.n}]`}</Text>
          ),
        )}
      </Body>
      {entry.citations.length > 0 && (
        <View style={styles.cites}>
          {entry.citations.map((c, i) => (
            <View key={c.source_id} style={styles.citeGroup}>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={fill(t.citeLabel, {
                  n: i + 1,
                  at: c.start_ms !== null ? formatClock(c.start_ms) : t.noTime,
                })}
                onPress={() =>
                  router.push({
                    pathname: '/session/[id]',
                    params: { id: c.session_id, at: c.start_ms !== null ? String(c.start_ms) : '' },
                  })
                }
                style={({ pressed }) => [styles.cite, pressed && styles.pressed]}
              >
                <UI tone="accent">{`[${i + 1}] ${c.start_ms !== null ? formatClock(c.start_ms) : t.noTime}`}</UI>
              </Pressable>
              {c.start_ms !== null && (
                <ListenButton
                  clipKey={`ask:${entry.id}:${c.source_id}`}
                  sessionId={c.session_id}
                  target={{ atMs: c.start_ms }}
                  compact
                />
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    gap: space.xl,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  back: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: space.lg },
  pressed: { opacity: 0.7 },
  title: { gap: space.xs },
  exchange: { gap: space.sm },
  mark: { color: color.dew },
  cites: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  citeGroup: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  cite: {
    minHeight: touch.min,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  bar: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.night.rim,
    backgroundColor: color.night.base,
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1,
    color: color.chalk,
    minHeight: touch.min,
    maxHeight: 140,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
});
