/**
 * Hafıza haritası bileşeni (Faz 7.12, README §8.7): dersin kartları Skia tuvalinde noktalar
 * olarak çizilir. Nokta opaklığı FSRS hatırlanma olasılığıdır; soluk noktalar buharlaşmak üzere
 * olan bilgilerdir. Bir bölgeye dokunmak o kartlarla kısa tekrar başlatır.
 */
import { Canvas, Circle } from '@shopify/react-native-skia';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Slab } from '@/design/components';
import { Caption } from '@/design/text';
import { color, space } from '@/design/tokens';
import {
  layoutMemoryMap,
  pickFadingCards,
  pickRegionCards,
  summarizeMemoryMap,
  type MemoryCard,
} from '@/features/study/memory-map';
import { fill, strings } from '@/i18n';

const t = strings.course;
const MAP_HEIGHT = 148;

export function MemoryMap({ cards }: { cards: readonly MemoryCard[] }) {
  const [width, setWidth] = useState(0);
  const summary = useMemo(() => summarizeMemoryMap(cards), [cards]);
  const dots = useMemo(() => layoutMemoryMap(cards, width, MAP_HEIGHT), [cards, width]);
  const fadingIds = useMemo(() => pickFadingCards(cards), [cards]);

  if (cards.length === 0) return null;

  function openCards(ids: readonly string[]) {
    if (!ids.length) return;
    router.push({ pathname: '/study', params: { cards: ids.join(',') } });
  }

  return (
    <Slab>
      <Caption tone="muted">
        {summary.fading > 0
          ? fill(t.memoryMapSummary, { total: summary.total, fading: summary.fading })
          : fill(t.statCards, { n: summary.total })}
      </Caption>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.memoryMap}
        accessibilityHint={t.memoryMapHint}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          if (!dots.length) return;
          const { locationX, locationY } = e.nativeEvent;
          const radius = Math.max(44, width * 0.22);
          openCards(pickRegionCards(dots, locationX, locationY, radius));
        }}
        style={styles.canvasWrap}
      >
        {width > 0 && (
          <Canvas style={{ width, height: MAP_HEIGHT }}>
            {dots.map((d) =>
              d.kind === 'unseen' ? (
                <Circle
                  key={d.id}
                  cx={d.x}
                  cy={d.y}
                  r={d.r}
                  color={color.chalkMuted}
                  opacity={d.opacity}
                  style="stroke"
                  strokeWidth={1.5}
                />
              ) : (
                <Circle
                  key={d.id}
                  cx={d.x}
                  cy={d.y}
                  r={d.r}
                  color={d.kind === 'fading' ? color.lamp : color.dew}
                  opacity={d.opacity}
                />
              ),
            )}
          </Canvas>
        )}
      </Pressable>
      <View style={styles.legend}>
        <LegendItem dotColor={color.dew} opacity={0.95} label={t.memoryMapFresh} />
        <LegendItem dotColor={color.lamp} opacity={0.45} label={t.memoryMapFading} />
        <LegendItem dotColor={color.chalkMuted} opacity={0.5} ring label={t.memoryMapUnseen} />
      </View>
      <Caption tone="muted">{t.memoryMapHint}</Caption>
      {fadingIds.length > 0 && (
        <Button label={fill(t.memoryMapRescue, { n: fadingIds.length })} onPress={() => openCards(fadingIds)} />
      )}
    </Slab>
  );
}

function LegendItem({
  dotColor,
  opacity,
  ring,
  label,
}: {
  dotColor: string;
  opacity: number;
  ring?: boolean;
  label: string;
}) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.swatch,
          ring
            ? { borderWidth: 1.5, borderColor: dotColor, opacity }
            : { backgroundColor: dotColor, opacity },
        ]}
      />
      <Caption tone="muted">{label}</Caption>
    </View>
  );
}

const styles = StyleSheet.create({
  canvasWrap: {
    width: '100%',
    height: MAP_HEIGHT,
    backgroundColor: color.night.base,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  swatch: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
