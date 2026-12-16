/**
 * Çalış (README §8.6, Faz 6.3). Üstte ince gök şeridi (%18); güneş soldan sağa ilerleyerek
 * bugünkü tekrarın ne kadarının bittiğini gösterir. Kart dokununca çevrilir; dört derece düğmesi
 * (altında FSRS aralık önizlemesi) yalnızca çevrildikten sonra etkin, kaydırma da aynı işi görür.
 * Bitişte ufuk sakin biçimde iner, gök açılır: çalışılan kart, hatırlama oranı, yarın kaç kart.
 * Kutlama efekti yok. Bütün veri telefonda; internet gerekmez.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Horizon, Sky, useSkyColors } from '@/design/components';
import { haptic } from '@/design/haptics';
import { duration, spring, useReducedMotion } from '@/design/motion';
import { Body, Caption, Title, UI } from '@/design/text';
import { color, horizon, radius, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { stopAudioClip } from '@/features/audio/player';
import { GRADES, intervalParts, type Grade } from '@/features/study/fsrs';
import { StudyQueue, summary } from '@/features/study/queue';
import { loadDeck, previewCard, recordReview, studyCounts, type Scope, type StudyCard } from '@/features/study/store';
import { fill, formatNumber, formatPercent, strings } from '@/i18n';
import { useSettings } from '@/state/settings';

import { FlipCard } from './flip-card';

const t = strings.study;
/** Erken gösterilecek kart yokken kuyruk bu aralıkla yeniden yoklanır. */
const RECHECK_MS = 15_000;
const SUN = 24;

type Phase = 'loading' | 'studying' | 'waiting' | 'done' | 'empty';
/** Önizlemenin hesaplandığı an ve dört derecenin vadeleri. */
type Preview = { at: number; due: Record<Grade, Date> };
type Stats = { done: number; remaining: number; result: ReturnType<typeof summary> | null };

export function StudyScreen({ scope }: { scope: Scope }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const skyText = useSkyColors().text;
  const retention = useSettings((s) => s.retention);
  const newPerDay = useSettings((s) => s.newPerDay);

  const queue = useRef<StudyQueue | null>(null);
  const cards = useRef(new Map<string, StudyCard>());
  const [phase, setPhase] = useState<Phase>('loading');
  const [current, setCurrent] = useState<StudyCard | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState<Stats>({ done: 0, remaining: 0, result: null });
  const [tomorrow, setTomorrow] = useState<number | null>(null);

  const y = useSharedValue(height * horizon.study);
  const sunX = useSharedValue(0);

  const advance = useCallback(async () => {
    const q = queue.current;
    if (!q) return;
    const now = new Date();
    stopAudioClip();
    setStats({ done: q.reviewed.length, remaining: q.remaining, result: q.reviewed.length ? summary(q.reviewed) : null });
    const next = q.next(now);
    setFlipped(false);
    setPreview(null);
    if (next) {
      const card = cards.current.get(next.cardId) ?? null;
      setCurrent(card);
      setPhase('studying');
      setPreview({ at: now.getTime(), due: await previewCard(localDb, next.cardId, now, retention) });
      return;
    }
    setCurrent(null);
    if (q.remaining > 0) {
      setPhase('waiting');
      return;
    }
    if (q.reviewed.length === 0) {
      setPhase('empty');
      return;
    }
    setPhase('done');
    setTomorrow((await studyCounts(localDb, now, newPerDay, scope)).tomorrow);
  }, [retention, newPerDay, scope]);

  useEffect(() => {
    let alive = true;
    loadDeck(localDb, new Date(), { newLimit: newPerDay, scope }).then((deck) => {
      if (!alive) return;
      queue.current = new StudyQueue(deck.entries);
      cards.current = deck.cards;
      advance();
    });
    return () => {
      alive = false;
      stopAudioClip();
    };
    // Deste ekran açılınca bir kez kurulur; ayar değişse de oturum ortasında yeniden kurulmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Öğrenme adımı bekleyen kart varsa kısa aralıkla yeniden yokla.
  useEffect(() => {
    if (phase !== 'waiting') return;
    const id = setInterval(advance, RECHECK_MS);
    return () => clearInterval(id);
  }, [phase, advance]);

  useEffect(() => {
    const target = phase === 'done' ? horizon.archive : horizon.study;
    y.value = reduced ? withTiming(height * target, { duration: duration.reducedCrossfade }) : withSpring(height * target, spring.horizon);
  }, [phase, height, reduced, y]);

  const { done, remaining } = stats;
  const total = done + remaining;
  const progress = phase === 'done' ? 1 : total === 0 ? 0 : done / total;
  useEffect(() => {
    const span = width - space.lg * 2 - SUN;
    sunX.value = reduced ? span * progress : withTiming(span * progress, { duration: 600 });
  }, [progress, width, reduced, sunX]);

  async function grade(g: Grade) {
    const q = queue.current;
    if (!q || !current || !flipped || busy) return;
    setBusy(true);
    setFailed(false);
    const now = new Date();
    try {
      const r = await recordReview(localDb, current.id, g, now, retention);
      q.answered(current.id, g, r.due, r.state, now);
      haptic(g === 1 ? 'wrong' : 'correct');
      await advance();
    } catch {
      haptic('error');
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const skyArea = useAnimatedStyle(() => ({ height: y.value }));
  const ground = useAnimatedStyle(() => ({ top: y.value }));
  const sun = useAnimatedStyle(() => ({ transform: [{ translateX: sunX.value }] }));
  const result = phase === 'done' ? stats.result : null;

  return (
    <View style={styles.root}>
      <Sky horizonY={y} still />
      <Animated.View style={[styles.sky, { paddingTop: insets.top }, skyArea]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <UI color={skyText}>{t.back}</UI>
          </Pressable>
          {total > 0 && phase !== 'done' && (
            <UI color={skyText} accessibilityLabel={fill(t.progress, { done, total })}>
              {fill(t.progress, { done, total })}
            </UI>
          )}
        </View>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          style={styles.sunTrack}
        >
          <Animated.View style={[styles.sun, sun]} />
        </View>
        {result && (
          <View style={styles.result} accessibilityLiveRegion="polite">
            <Title color={skyText}>{t.doneTitle}</Title>
            <Body color={skyText}>{fill(t.doneCards, { n: result.cards })}</Body>
            {result.recall !== null && (
              <Body color={skyText}>{fill(t.doneRecall, { p: formatPercent(result.recall) })}</Body>
            )}
            {tomorrow !== null && (
              <Body color={skyText}>{tomorrow > 0 ? fill(t.doneTomorrow, { n: tomorrow }) : t.doneTomorrowNone}</Body>
            )}
          </View>
        )}
      </Animated.View>

      <Animated.View style={[styles.ground, ground]}>
        <Horizon />
        <View style={[styles.groundContent, { paddingBottom: insets.bottom + space.lg }]}>
          {phase === 'studying' && current && (
            <>
              <View style={styles.cardArea}>
                <FlipCard key={current.id} card={current} flipped={flipped} onFlip={() => setFlipped(true)} onGrade={grade} />
              </View>
              {failed && <Caption tone="error">{t.error}</Caption>}
              {flipped ? (
                <GradeRow preview={preview} disabled={busy} onGrade={grade} />
              ) : (
                <Button label={t.flip} primary onPress={() => setFlipped(true)} />
              )}
            </>
          )}
          {phase === 'waiting' && (
            <View style={styles.center}>
              <Body tone="muted">{fill(t.later, { n: remaining })}</Body>
              <Button label={t.finish} onPress={() => router.back()} />
            </View>
          )}
          {phase === 'empty' && (
            <View style={styles.center}>
              <Title>{t.emptyTitle}</Title>
              <Body tone="muted">{t.empty}</Body>
              <Button label={t.back} onPress={() => router.back()} />
            </View>
          )}
          {phase === 'done' && (
            <View style={styles.center}>
              <Button label={t.finish} primary onPress={() => router.back()} />
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

function GradeRow({
  preview,
  disabled,
  onGrade,
}: {
  preview: Preview | null;
  disabled: boolean;
  onGrade: (g: Grade) => void;
}) {
  return (
    <View style={styles.grades}>
      {GRADES.map((g) => {
        const label = t.grades[g - 1];
        const due = preview?.due[g];
        const parts = due && preview ? intervalParts(due.getTime() - preview.at) : null;
        const interval = parts ? fill(t.interval[parts.unit], { n: formatNumber(parts.n) }) : '';
        return (
          <Pressable
            key={g}
            accessibilityRole="button"
            accessibilityLabel={interval ? `${label}, ${interval}` : label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onGrade(g)}
            style={({ pressed }) => [styles.grade, g === 3 && styles.gradeGood, pressed && styles.pressed]}
          >
            <UI tone={g === 1 ? 'attention' : g === 3 ? 'accent' : 'night'}>{label}</UI>
            <Caption tone="muted">{interval}</Caption>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  sky: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden', paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch.min },
  back: { minHeight: touch.min, justifyContent: 'center', paddingRight: space.lg },
  sunTrack: { height: SUN, justifyContent: 'center' },
  sun: { width: SUN, height: SUN, borderRadius: radius.pill, backgroundColor: color.lamp },
  result: { gap: space.sm, paddingTop: space.lg },
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: color.night.base },
  groundContent: { flex: 1, paddingHorizontal: space.lg, paddingTop: space.xl, gap: space.lg },
  cardArea: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', gap: space.lg },
  grades: { flexDirection: 'row', gap: space.sm },
  grade: {
    flex: 1,
    minHeight: touch.min + space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  gradeGood: { borderWidth: 1, borderColor: color.dew },
  pressed: { opacity: 0.7 },
});
