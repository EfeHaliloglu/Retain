/**
 * Ufuk geçişi denemesi (Faz 3 kabul kriteri: telefonda 60 fps, Perf Monitor ile ölçülür).
 * Üç sekme, gerçek `HorizonNavigator`; Kayıt sekmesinde bulutlar akar.
 */
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { strings } from '@/i18n';

import { HorizonNavigator, Slab, Sun, useSkyColors, type Tab } from '../components';
import { Caption, CardFront, Display, Title } from '../text';
import { space } from '../tokens';

type Key = 'record' | 'archive' | 'study';

const tabs: readonly Tab<Key>[] = [
  { key: 'record', label: strings.nav.record, stop: 'record' },
  { key: 'archive', label: strings.nav.archive, stop: 'archive' },
  { key: 'study', label: strings.nav.study, stop: 'study' },
];

export function HorizonDemo() {
  const [tab, setTab] = useState<Key>('record');
  const [live, setLive] = useState(false);
  const focused = useIsFocused();
  const sky = useSkyColors();
  const t = strings.showroom;

  return (
    <HorizonNavigator
      tabs={tabs}
      selected={tab}
      onSelect={setTab}
      drift={focused && tab === 'record'}
      busy={tab === 'archive'}
      sky={
        <View style={styles.sky}>
          {/* Kısa ekranda (< 640 dp) gök içeriği sıkışır: başlık küçülür, düğmeler küçülmez (README §6.9). */}
          <Display color={sky.text} shrink>
            {t.recordSky}
          </Display>
          {tab === 'record' && (
            <Sun live={live} label={live ? t.sunLive : t.sunIdle} onPress={() => setLive((v) => !v)} />
          )}
        </View>
      }
      ground={
        <ScrollView contentContainerStyle={styles.ground}>
          <Caption tone="muted">{t.horizonHint}</Caption>
          <Title>{tab === 'study' ? t.studyGround : t.archiveGround}</Title>
          <Slab>
            <CardFront>{t.cardSample}</CardFront>
          </Slab>
        </ScrollView>
      }
    />
  );
}

const styles = StyleSheet.create({
  sky: { flex: 1, padding: space.lg, gap: space.lg, alignItems: 'center', justifyContent: 'center' },
  ground: { padding: space.lg, gap: space.md },
});
