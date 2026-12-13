/**
 * Ufuk gezinmesi (README §7.1, §7.6, §8): ekranın üstü gök, altı gece; sekme değişince ufuk
 * yeni yüksekliğe yayla gider (Kayıt %68, Arşiv %45, Çalış %18). Gök içeriği ufukla sıkışır.
 * Sekmeler ikonsuz kelimelerdir; seçili sekme geniş kesite 180 ms çapraz geçişle döner.
 * Azaltılmış harekette ufuk zıplar ve içerik 150 ms'de belirir. Sekmeler sıradan düğmelerdir
 * (hareketin düğme karşılığı, §7.11).
 */
import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { deviceClass } from '@/lib/device-class';

import { duration, spring, useReducedMotion } from '../motion';
import { tones } from '../text';
import { color, horizon, space, touch, type HorizonStop } from '../tokens';
import { forFontScale, type } from '../type';
import { Horizon } from './horizon';
import { Sky } from './sky';

export type Tab<K extends string> = { key: K; label: string; stop: HorizonStop };

type Props<K extends string> = {
  tabs: readonly Tab<K>[];
  selected: K;
  onSelect: (key: K) => void;
  /** Gök bölgesine yerleşen içerik (ufkun üstü). */
  sky?: ReactNode;
  /** Gece zeminine yerleşen içerik (ufkun altı). */
  ground?: ReactNode;
  /** Ufuk çizgisindeki yükleme ışığı. */
  progress?: number;
  busy?: boolean;
  /** Bulut akışı (yalnızca Kayıt ekranı odaktayken). */
  drift?: boolean;
  /** Düşük sınıf cihaz: gök statik (varsayılan `deviceClass()`'tan). */
  still?: boolean;
};

export function HorizonNavigator<K extends string>({
  tabs,
  selected,
  onSelect,
  sky,
  ground,
  progress,
  busy,
  drift,
  still = deviceClass() === 'low',
}: Props<K>) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const stop = tabs.find((t) => t.key === selected)?.stop ?? 'record';
  const target = height * horizon[stop];
  const y = useSharedValue(target);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (reduced || still) {
      y.value = target;
      fade.value = 0;
      fade.value = withTiming(1, { duration: duration.reducedCrossfade });
    } else {
      y.value = withSpring(target, spring.horizon);
    }
  }, [target, reduced, still, y, fade]);

  const skyArea = useAnimatedStyle(() => ({ height: y.value, opacity: fade.value }));
  const groundArea = useAnimatedStyle(() => ({ top: y.value, opacity: fade.value }));

  return (
    <View style={styles.root}>
      <Sky horizonY={y} drift={drift} still={still} />
      <Animated.View style={[styles.skyArea, { paddingTop: insets.top }, skyArea]}>{sky}</Animated.View>
      <Animated.View style={[styles.ground, groundArea]}>
        <Horizon progress={progress} busy={busy} />
        <View style={styles.groundContent}>{ground}</View>
        <View
          accessibilityRole="tablist"
          style={[styles.tabs, { paddingBottom: Math.max(insets.bottom, space.sm) }]}
        >
          {tabs.map((t) => (
            <TabButton key={t.key} label={t.label} selected={t.key === selected} onPress={() => onSelect(t.key)} />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

function TabButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const wide = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    wide.value = withTiming(selected ? 1 : 0, { duration: duration.tabCrossfade });
  }, [selected, wide]);
  const wideStyle = useAnimatedStyle(() => ({ opacity: wide.value }));
  const narrowStyle = useAnimatedStyle(() => ({ opacity: 1 - wide.value }));
  const tone = { color: selected ? tones.night : tones.muted };
  const { fontScale } = useWindowDimensions();

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
    >
      {/* İki statik kesit üst üste; genişlik animasyonu yok (README §7.4). */}
      <Animated.View style={[styles.tabLabel, narrowStyle]}>
        <Text style={[forFontScale(type.tab, fontScale), tone]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.tabLabel, wideStyle]}>
        <Text style={[forFontScale(type.tabSelected, fontScale), tone]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  skyArea: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: color.night.base },
  groundContent: { flex: 1 },
  tabs: { flexDirection: 'row', backgroundColor: color.night.base, paddingTop: space.sm },
  tab: { flex: 1, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
