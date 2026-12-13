/**
 * Ufuk çizgisi (README §7.1, §7.6). İskelet parıltısı yerine yükleme durumu burada gösterilir:
 * `progress` 0–1 ise ışık soldan o orana kadar dolar; `busy` ise ince bir ışık çizgi boyunca
 * gidip gelir. Azaltılmış harekette gidip gelme yerine sabit, yarı parlak çizgi.
 */
import { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '../motion';
import { color } from '../tokens';

const LIGHT_WIDTH = 0.28; // ekran genişliğinin oranı
const SWEEP_MS = 1600;

type Props = { progress?: number; busy?: boolean; style?: StyleProp<ViewStyle> };

export function Horizon({ progress, busy = false, style }: Props) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const sweep = useSharedValue(0);
  const fill = useSharedValue(progress ?? 0);

  useEffect(() => {
    fill.value = withTiming(Math.min(1, Math.max(0, progress ?? 0)), { duration: 300 });
  }, [progress, fill]);

  useEffect(() => {
    if (busy && !reduced) {
      sweep.value = 0;
      sweep.value = withRepeat(withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.quad) }), -1, true);
    } else {
      cancelAnimation(sweep);
    }
    return () => cancelAnimation(sweep);
  }, [busy, reduced, sweep]);

  const fillStyle = useAnimatedStyle(() => ({ width: fill.value * width }));
  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sweep.value * width * (1 - LIGHT_WIDTH) }],
  }));

  return (
    <View
      style={[styles.line, style]}
      accessibilityRole={progress !== undefined || busy ? 'progressbar' : undefined}
      accessibilityValue={progress !== undefined ? { min: 0, max: 100, now: Math.round(progress * 100) } : undefined}
    >
      {progress !== undefined && <Animated.View style={[styles.light, fillStyle]} />}
      {busy && (
        <Animated.View
          style={[styles.light, { width: width * LIGHT_WIDTH, opacity: reduced ? 0.6 : 1 }, sweepStyle]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { height: 2, backgroundColor: color.night.glow, overflow: 'hidden' },
  light: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color.dew },
});
