/**
 * Gök (README §7.1, §7.12): Skia doğrusal gradyanı ve 2–3 bulut. Renkler cihaz saatine göre
 * (`sky.ts`), dakikada bir güncellenir. Bulutlar yalnızca `drift` açıkken (Kayıt ekranı, odakta)
 * ve azaltılmış hareket kapalıyken çok yavaş akar. `still` (düşük sınıf cihaz) her hareketi durdurur.
 * `horizonY` verilirse gradyan ufka kadar uzar: ufuk inip kalkınca gök de onunla sıkışır.
 */
import { BlurMask, Canvas, Group, LinearGradient, Oval, Rect, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { deviceClass } from '@/lib/device-class';

import { duration, motion, useReducedMotion } from '../motion';
import { skyColorsFor, type SkyColors } from '../sky';

/** Bulutlar ufuk renginin yarı saydam hali: gökten ayrı bir renk getirmez. */
const CLOUD_OPACITY = 0.38;

/** Dakikada bir yenilenen saat göğü renkleri. */
export function useSkyColors(at?: Date): SkyColors {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (at) return;
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, [at]);
  const shown = at ?? now;
  return useMemo(() => skyColorsFor(shown), [shown]);
}

type Props = {
  /** Ufkun ekrandaki y konumu (dp). Yoksa gök bütün yüksekliği kaplar. */
  horizonY?: SharedValue<number>;
  drift?: boolean;
  still?: boolean;
  /** Vitrin ve testler için sabit saat. */
  at?: Date;
};

export function Sky({ horizonY, drift = false, still = deviceClass() === 'low', at }: Props) {
  const { width, height, scale } = useWindowDimensions();
  const colors = useSkyColors(at);
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const fallbackY = useSharedValue(height);
  const y = horizonY ?? fallbackY;

  useEffect(() => {
    if (drift && !still && !reduced) {
      offset.value = withRepeat(
        withTiming(width * motion.cloudDriftFraction, {
          duration: duration.cloudDrift,
          easing: Easing.linear,
        }),
        -1,
        true,
      );
    } else {
      cancelAnimation(offset);
    }
    return () => cancelAnimation(offset);
  }, [drift, still, reduced, width, offset]);

  const end = useDerivedValue(() => vec(0, Math.max(1, y.value)));
  const skyHeight = useDerivedValue(() => Math.max(0, y.value));
  const clouds = useDerivedValue(() => [{ translateX: offset.value }]);
  const cloudsY = useDerivedValue(() => [{ translateY: y.value * 0.12 }]);

  return (
    // Yoğunluk değişince (ekran yakınlaştırma) Skia tuvali eski ölçekte kalıyordu: yeniden kur.
    <Canvas key={scale} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Rect x={0} y={0} width={width} height={skyHeight}>
        <LinearGradient start={vec(0, 0)} end={end} colors={[colors.top, colors.horizon]} />
      </Rect>
      <Group transform={cloudsY}>
        <Group transform={clouds} opacity={CLOUD_OPACITY} color={colors.horizon}>
          <BlurMask blur={14} style="normal" />
          <Oval x={-width * 0.15} y={0} width={width * 0.55} height={34} />
          <Oval x={width * 0.12} y={-14} width={width * 0.3} height={30} />
          <Oval x={width * 0.58} y={46} width={width * 0.46} height={26} />
          <Oval x={width * 0.7} y={34} width={width * 0.22} height={24} />
        </Group>
      </Group>
    </Canvas>
  );
}
