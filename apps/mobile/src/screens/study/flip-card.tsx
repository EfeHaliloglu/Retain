/**
 * Çalışma kartı (README §8.6, Faz 6.3): dokununca `rotateY` ile çevrilir (380 ms, perspektif
 * 1200). Çevrildikten sonra dört yöne kaydırarak derecelendirilir; eşik aşılmazsa kart yerine
 * döner. Azaltılmış harekette çevirme kısa çapraz geçiş, kaydırma yine çalışır (düğmeler de var).
 */
import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { MathText, Slab } from '@/design/components';
import { haptic } from '@/design/haptics';
import { duration, motion, useReducedMotion } from '@/design/motion';
import { Caption, CardFront } from '@/design/text';
import { skyForDate, space } from '@/design/tokens';
import { hasLatex } from '@/features/math/latex';
import { cardFaces, plain, type Span } from '@/features/study/faces';
import type { Grade } from '@/features/study/fsrs';
import type { StudyCard } from '@/features/study/store';
import { gradeForSwipe } from '@/features/study/swipe';
import { strings } from '@/i18n';
import { ListenButton } from '@/screens/shared/listen-button';

const t = strings.study;

type Props = {
  card: StudyCard;
  flipped: boolean;
  onFlip: () => void;
  onGrade: (g: Grade) => void;
};

export function FlipCard({ card, flipped, onFlip, onGrade }: Props) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(flipped ? 1 : 0);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);

  useEffect(() => {
    turn.value = reduced ? flipped ? 1 : 0 : withTiming(flipped ? 1 : 0, { duration: duration.cardFlip });
    if (!flipped) {
      dx.value = 0;
      dy.value = 0;
    }
  }, [flipped, reduced, turn, dx, dy, card.id]);

  const pan = usePanGesture({
    enabled: flipped,
    minDistance: 12,
    onUpdate: (e) => {
      'worklet';
      dx.set(e.translationX);
      dy.set(e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      const g = gradeForSwipe(e.translationX, e.translationY, motion.swipeThreshold);
      if (g === null || e.canceled) {
        dx.set(withSpring(0));
        dy.set(withSpring(0));
        return;
      }
      scheduleOnRN(onGrade, g);
    },
  });

  const front = useAnimatedStyle(() => ({
    opacity: reduced ? 1 - turn.value : turn.value < 0.5 ? 1 : 0,
    transform: [{ perspective: motion.cardPerspective }, { rotateY: `${interpolate(turn.value, [0, 1], [0, 180])}deg` }],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: reduced ? turn.value : turn.value >= 0.5 ? 1 : 0,
    transform: [
      { perspective: motion.cardPerspective },
      { rotateY: `${interpolate(turn.value, [0, 1], [180, 360])}deg` },
    ],
  }));
  const drag = useAnimatedStyle(() => ({
    transform: [
      { translateX: dx.value },
      { translateY: dy.value },
      { rotateZ: `${dx.value / 40}deg` },
    ],
  }));

  const where = card.courseTitle ?? t.noCourse;
  const faces = cardFaces(card);
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.wrap, drag]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${flipped ? t.backFace : t.frontFace}: ${flipped ? plain(faces.back) : plain(faces.front)}`}
          accessibilityHint={flipped ? t.gradeHint : t.flipHint}
          accessibilityLiveRegion="polite"
          disabled={flipped}
          onPress={() => {
            haptic('cardFlip');
            onFlip();
          }}
          style={styles.press}
        >
          <Animated.View style={[styles.face, front]} pointerEvents={flipped ? 'none' : 'auto'}>
            <Face card={card} where={where}>
              <Spans spans={faces.front} />
            </Face>
          </Animated.View>
          <Animated.View style={[styles.face, back]} pointerEvents={flipped ? 'auto' : 'none'}>
            <Face card={card} where={where}>
              <Spans spans={faces.back} />
              {card.extra ? <MathText text={card.extra} tone="muted" align="center" /> : null}
              {card.sourceIds.length > 0 && (
                <ListenButton
                  clipKey={`study:${card.id}`}
                  sessionId={card.sessionId}
                  target={{ sourceIds: card.sourceIds }}
                />
              )}
            </Face>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

/** Boşluk ve cevap parçaları `dew` renginde; formül varsa yerel KaTeX ile çizilir. */
function Spans({ spans }: { spans: Span[] }) {
  const full = spans.map((s) => s.text).join('');
  if (hasLatex(full)) {
    return <MathText text={full} variant="card" align="center" />;
  }
  return (
    <CardFront>
      {spans.map((s, i) =>
        s.answer ? (
          <CardFront key={i} tone="accent">
            {s.text}
          </CardFront>
        ) : (
          s.text
        ),
      )}
    </CardFront>
  );
}

function Face({ card, where, children }: { card: StudyCard; where: string; children: ReactNode }) {
  return (
    <Slab sky={skyForDate(card.at)} fill style={styles.slab}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      <View style={styles.meta}>
        <Caption tone="muted">{where}</Caption>
        {card.origin === 'mistake' && <Caption tone="attention">{t.mistake}</Caption>}
      </View>
    </Slab>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  press: { flex: 1 },
  face: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden' },
  slab: { flex: 1 },
  body: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: space.lg },
  meta: { alignItems: 'center', gap: space.xs },
});
