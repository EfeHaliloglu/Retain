/**
 * Yoğuşma katmanı (README §7.6, Faz 8.1): işleme tamamlandığında tek seferlik orkestra anı.
 * - Bulutlar 600 ms'de koyulaşır.
 * - En fazla 24 `dew` damlası farklı gecikmelerle ufuktan düşer ve zeminde levhaya dönüşür.
 * - Toplam en fazla 2,2 s; dokununca hemen atlanır.
 * - Azaltılmış harekette 150 ms'lik basit belirme ile tamamlanır.
 */
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { planCondensationDrops, type DropPlan } from '@/design/condensation';
import { duration, useReducedMotion } from '@/design/motion';
import { color, radius } from '@/design/tokens';
import { strings } from '@/i18n';

type Props = {
  cardCount: number;
  horizonY: number;
  onComplete: () => void;
};

export function Condensation({ cardCount, horizonY, onComplete }: Props) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const drops = useMemo(
    () => (reduced ? [] : planCondensationDrops(cardCount, width, horizonY, height)),
    [reduced, cardCount, width, horizonY, height],
  );

  const cloudShade = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      fade.value = withTiming(0, { duration: duration.reducedCrossfade });
      const id = setTimeout(onComplete, duration.reducedCrossfade);
      return () => clearTimeout(id);
    }

    cloudShade.value = withSequence(
      withTiming(0.36, { duration: duration.cloudsDarken, easing: Easing.out(Easing.quad) }),
      withDelay(
        Math.max(0, duration.condensationMax - duration.cloudsDarken - 260),
        withTiming(0, { duration: 260 }),
      ),
    );
    fade.value = withDelay(
      duration.condensationMax - 220,
      withTiming(0, { duration: 220 }),
    );
    const id = setTimeout(onComplete, duration.condensationMax);
    return () => clearTimeout(id);
  }, [reduced, cloudShade, fade, onComplete]);

  const skyDarkenStyle = useAnimatedStyle(() => ({
    opacity: cloudShade.value,
  }));
  const overlayStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
  }));

  return (
    <Animated.View style={[styles.overlay, overlayStyle]} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.session.skipCondensation}
        onPress={onComplete}
        style={styles.hit}
      >
        {/* Bulut koyulaşması: gök bölgesinde 600 ms'de belirir */}
        <Animated.View style={[styles.cloudShade, { height: horizonY }, skyDarkenStyle]} pointerEvents="none" />
        {/* Damla → levha dönüşümü */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {drops.map((d) => (
            <Drop key={d.id} plan={d} />
          ))}
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Drop({ plan }: { plan: DropPlan }) {
  const fall = useSharedValue(0);
  const morph = useSharedValue(0);

  useEffect(() => {
    fall.value = withDelay(
      plan.delayMs,
      withTiming(1, { duration: plan.fallMs, easing: Easing.in(Easing.quad) }),
    );
    morph.value = withDelay(
      plan.delayMs + plan.fallMs,
      withTiming(1, { duration: plan.morphMs, easing: Easing.out(Easing.cubic) }),
    );
  }, [plan, fall, morph]);

  const style = useAnimatedStyle(() => {
    const y = interpolate(fall.value, [0, 1], [plan.startY, plan.endY]);
    const w = interpolate(morph.value, [0, 1], [6, plan.slabWidth]);
    const h = interpolate(morph.value, [0, 1], [10, plan.slabHeight]);
    const br = interpolate(morph.value, [0, 1], [5, radius.slab]);
    const opacity = fall.value === 0 ? 0 : interpolate(morph.value, [0, 0.8, 1], [0.95, 0.85, 0]);
    return {
      opacity,
      width: w,
      height: h,
      borderRadius: br,
      transform: [{ translateX: plan.x - w / 2 }, { translateY: y - h / 2 }],
    };
  });

  return <Animated.View style={[styles.drop, style]} />;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 20 },
  hit: { flex: 1 },
  cloudShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: color.night.base,
  },
  drop: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: color.dew,
  },
});
