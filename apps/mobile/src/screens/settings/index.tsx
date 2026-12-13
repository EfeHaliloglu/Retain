/**
 * Ayarlar iskeleti (README §8.10, Faz 3.14): sunucu durumu, eşleştirmeyi kaldır, titreşim,
 * azaltılmış hareket. Düz liste; diğer ayarlar ait oldukları fazda eklenir.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { unwrap } from '@/api/client';
import { isApiError } from '@/api/errors';
import { meSchema } from '@/api/schemas';
import { Slab } from '@/design/components';
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { color, space, touch } from '@/design/tokens';
import { strings } from '@/i18n';
import { useConnection } from '@/state/connection';
import { useSettings } from '@/state/settings';

const t = strings.settings;

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { api, baseUrl, unpair } = useConnection();
  const settings = useSettings();

  const me = useQuery({
    queryKey: ['me', baseUrl],
    enabled: !!api,
    queryFn: () => unwrap(api!.GET('/v1/me'), meSchema),
  });

  const status = me.isPending
    ? t.checking
    : me.isSuccess
      ? t.online
      : isApiError(me.error) && me.error.unauthorized
        ? t.revoked
        : t.offline;

  function confirmUnpair() {
    Alert.alert(t.unpair, t.unpairConfirm, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.unpairYes,
        style: 'destructive',
        onPress: async () => {
          await unpair();
          router.replace('/pair');
        },
      },
    ]);
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xxl },
      ]}
    >
      <Display>{t.title}</Display>

      <Section title={t.server}>
        <Row label={t.address}>
          <Body selectable>{baseUrl ?? '—'}</Body>
        </Row>
        {me.data && (
          <Row label={t.device}>
            <Body>{me.data.device_name}</Body>
          </Row>
        )}
        <Row label={t.status}>
          <Body tone={me.isError ? 'error' : me.isSuccess ? 'accent' : 'muted'} accessibilityLiveRegion="polite">
            {status}
          </Body>
        </Row>
        <Pressable
          accessibilityRole="button"
          onPress={confirmUnpair}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <UI tone="error">{t.unpair}</UI>
        </Pressable>
      </Section>

      <Section title={t.feel}>
        <Toggle label={t.haptics} value={settings.haptics} onChange={settings.setHaptics} />
        <Toggle
          label={t.reduceMotion}
          note={t.reduceMotionNote}
          value={settings.reduceMotion}
          onChange={settings.setReduceMotion}
        />
      </Section>

      <Section title={t.timetable}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/schedule')}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <UI tone="accent">{t.timetableOpen}</UI>
        </Pressable>
      </Section>

      <Section title={t.outputs}>
        <Toggle
          label={t.meetingStudy}
          note={t.meetingStudyNote}
          value={settings.meetingStudy}
          onChange={settings.setMeetingStudy}
        />
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Title>{title}</Title>
      <Slab>{children}</Slab>
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Caption tone="muted">{label}</Caption>
      {children}
    </View>
  );
}

function Toggle({
  label,
  note,
  value,
  onChange,
}: {
  label: string;
  note?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggle}>
      <View style={styles.toggleText}>
        <UI>{label}</UI>
        {note && <Caption tone="muted">{note}</Caption>}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: color.night.glow, true: color.dew }}
        thumbColor={color.chalk}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: { paddingHorizontal: space.lg, gap: space.xxl },
  section: { gap: space.md },
  row: { gap: space.xs },
  action: { minHeight: touch.min, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: touch.min },
  toggleText: { flex: 1, gap: space.xs },
});
