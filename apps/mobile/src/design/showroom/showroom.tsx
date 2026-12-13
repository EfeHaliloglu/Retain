/**
 * Tasarım vitrini (README §8.11, Faz 3.8): token'lar, tip ölçeği (her kesitte Türkçe glif satırı),
 * bileşenler ve ufuk geçişine giriş. Faz 3'ün kabul kriteri bu ekrandır. Yalnızca geliştirmede.
 * Ham kesit adları ve hex değerleri burada görünür; bu yüzden ekran `src/design` altında yaşar.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPercent, strings } from '@/i18n';

import { Horizon, Slab, Sun, useSkyColors } from '../components';
import { fontAssets } from '../fonts';
import { Icon, iconNames } from '../icons';
import { Body, BodyStrong, Caption, CardFront, Display, Timer, Title, UI } from '../text';
import { color, radius, skies, space, touch } from '../tokens';

const t = strings.showroom;

function flatColors(): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(color)) {
    if (typeof v === 'string') out.push([k, v]);
    else for (const [k2, v2] of Object.entries(v)) out.push([`${k}.${k2}`, v2]);
  }
  return out;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Title>{title}</Title>
      {children}
    </View>
  );
}

export function Showroom() {
  const insets = useSafeAreaInsets();
  const now = useSkyColors();
  const [live, setLive] = useState(false);
  const [progress, setProgress] = useState(0.35);
  const level = useSharedValue(0);

  useEffect(() => {
    // Gerçek ses seviyesi yok: hale için sahte, nefes alan bir seviye.
    level.value = live
      ? withRepeat(withSequence(withTiming(0.9, { duration: 420 }), withTiming(0.2, { duration: 640 })), -1)
      : withTiming(0, { duration: 200 });
  }, [live, level]);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xxxl }]}
    >
      <Display>{t.title}</Display>

      <Section title={t.colors}>
        <View style={styles.swatches}>
          {flatColors().map(([name, hex]) => (
            <View key={name} style={styles.swatch}>
              <View style={[styles.chip, { backgroundColor: hex }]} />
              <UI>{name}</UI>
              <Caption tone="muted">{hex}</Caption>
            </View>
          ))}
        </View>
      </Section>

      <Section title={t.skies}>
        {Object.values(skies).map((s) => (
          <Slab key={s.name} sky={s}>
            <UI>{s.name}</UI>
            <Caption tone="muted">{`${s.top} → ${s.horizon}`}</Caption>
          </Slab>
        ))}
        <View style={[styles.skyNow, { backgroundColor: now.top }]}>
          <View style={[styles.skyNowHorizon, { backgroundColor: now.horizon }]} />
          <Title color={now.text}>{t.skyNow}</Title>
        </View>
      </Section>

      <Section title={t.type}>
        <Display>{t.glyphs}</Display>
        <Timer>{t.timerSample}</Timer>
        <Title>{t.glyphs}</Title>
        <UI>{t.glyphs}</UI>
        <CardFront>{t.cardSample}</CardFront>
        <Body>{t.bodySample}</Body>
        <BodyStrong>{t.bodySample}</BodyStrong>
        <Caption>{t.captionSample}</Caption>
      </Section>

      <Section title={t.cuts}>
        {Object.keys(fontAssets).map((name) => (
          <View key={name} style={styles.cut}>
            <Caption tone="muted">{name}</Caption>
            <Text style={[styles.cutSample, { fontFamily: name }]}>{t.glyphs}</Text>
          </View>
        ))}
      </Section>

      <Section title={t.components}>
        <Caption tone="muted">{t.sun}</Caption>
        <View style={[styles.skyPanel, { backgroundColor: color.sky.zenith }]}>
          <Sun live={live} level={level} label={live ? t.sunLive : t.sunIdle} onPress={() => setLive((v) => !v)} />
        </View>

        <Caption tone="muted">{t.horizonLine}</Caption>
        <View style={styles.row}>
          {[0, 0.35, 0.7, 1].map((p) => (
            <Pressable
              key={p}
              accessibilityRole="button"
              onPress={() => setProgress(p)}
              style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
            >
              <UI tone="sky">{`${t.horizonProgress} ${formatPercent(p)}`}</UI>
            </Pressable>
          ))}
        </View>
        <Horizon progress={progress} />
        <Caption tone="muted">{t.horizonBusy}</Caption>
        <Horizon busy />

        <Caption tone="muted">{t.slab}</Caption>
        <Slab sky={now.palette}>
          <CardFront>{t.cardSample}</CardFront>
        </Slab>
        <Caption tone="muted">{t.layer}</Caption>
        <Slab layer height={88}>
          <UI>{t.captionSample}</UI>
        </Slab>

        <Caption tone="muted">{t.icons}</Caption>
        <View style={styles.row}>
          {iconNames.map((n) => (
            <View key={n} style={styles.icon}>
              <Icon name={n} size={32} />
              <Caption tone="muted">{n}</Caption>
            </View>
          ))}
        </View>
      </Section>

      <Pressable
        accessibilityRole="link"
        onPress={() => router.push('/dev/horizon')}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
      >
        <UI tone="sky">{t.openHorizon}</UI>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: { paddingHorizontal: space.lg, gap: space.xxl },
  section: { gap: space.md },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  swatch: { minWidth: 104, gap: space.xs },
  chip: { height: 48, borderRadius: radius.slab, borderWidth: 1, borderColor: color.night.glow },
  skyNow: { height: 120, justifyContent: 'flex-end', padding: space.lg, overflow: 'hidden', borderRadius: radius.slab },
  skyNowHorizon: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, opacity: 0.6 },
  cut: { gap: space.xs },
  cutSample: { color: color.chalk, fontSize: 18, lineHeight: 26 },
  skyPanel: { alignItems: 'center', paddingVertical: space.xl, borderRadius: radius.slab },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: color.sky.horizon,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  pressed: { opacity: 0.7 },
  icon: { alignItems: 'center', gap: space.xs, width: 64 },
});
