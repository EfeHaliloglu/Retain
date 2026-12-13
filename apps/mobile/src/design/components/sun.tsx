/**
 * Güneş (README §7.5, §7.6): gökteki kayıt düğmesi. Tam daire; kayıt sürerken hale yarıçapı
 * ses seviyesini (`level`, 0–1) 100 ms yumuşatmayla izler. Hale rengi `lamp`.
 * Dokunma hedefi güneşin kendisi (en az 48 dp); erişilebilirlik etiketi zorunlu.
 */
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { haptic } from '../haptics';
import { duration } from '../motion';
import { color, touch } from '../tokens';

type Props = {
  size?: number;
  live?: boolean;
  /** 0–1 ses seviyesi; yalnızca `live` iken okunur. */
  level?: SharedValue<number>;
  label: string;
  onPress?: () => void;
};

const HALO_MAX = 0.55; // güneş yarıçapına göre en büyük hale genişliği

export function Sun({ size = 120, live = false, level, label, onPress }: Props) {
  const d = Math.max(size, touch.min);
  const fallback = useSharedValue(0);
  const raw = level ?? fallback;
  const smooth = useDerivedValue(() =>
    withTiming(live ? raw.value : 0, { duration: duration.sunHaloSmoothing }),
  );
  const shown = useSharedValue(live ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(live ? 1 : 0, { duration: 240 });
  }, [live, shown]);

  const halo = useAnimatedStyle(() => ({
    opacity: shown.value * 0.4,
    transform: [{ scale: 1 + HALO_MAX * 0.3 + smooth.value * HALO_MAX }],
  }));

  return (
    <View style={{ width: d * (1 + HALO_MAX * 1.3), height: d * (1 + HALO_MAX * 1.3) }}>
      <View style={styles.center}>
        <Animated.View
          pointerEvents="none"
          style={[{ width: d, height: d, borderRadius: d / 2, backgroundColor: color.lamp }, halo]}
        />
      </View>
      <View style={styles.center}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected: live }}
          onPress={() => {
            haptic('recordToggle');
            onPress?.();
          }}
          style={({ pressed }) => ({
            width: d,
            height: d,
            borderRadius: d / 2,
            backgroundColor: live ? color.lamp : color.sky.horizon,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
