/**
 * Ayarlar (README §8.10): sunucu durumu, eşleştirmeyi kaldır, titreşim, azaltılmış hareket, ders
 * programı, toplantı çıktıları; çalışma (hedef hatırlama oranı, günlük yeni kart) ve bildirimler
 * (Faz 6), maliyet (Faz 7.11), dışa aktarma (Faz 7.9). Bildirim izni yalnızca bir bildirim ayarı
 * açılınca istenir.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { unwrap } from '@/api/client';
import { isApiError } from '@/api/errors';
import { meSchema } from '@/api/schemas';
import { Slab } from '@/design/components';
import { haptic } from '@/design/haptics';
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { color, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { BackupError, backupNow, lastBackupAt, restoreFromServer } from '@/features/backup/review-state';
import { formatHm } from '@/features/schedule/slots';
import { CARD_LANG_MODES } from '@/features/upload/enqueue';
import { ensurePermission } from '@/features/notify';
import { formatUsd, useUsage } from '@/features/usage/usage';
import { fill, formatDay, formatPercent, lang, strings } from '@/i18n';
import { ExportActions } from '@/screens/shared/export-actions';
import { Chip } from '@/screens/shared/session-setup';
import { useConnection } from '@/state/connection';
import { useSettings } from '@/state/settings';

const t = strings.settings;
const RETENTIONS = [0.85, 0.9, 0.95] as const;
const NEW_PER_DAY = [10, 20, 30, 50] as const;
const REMINDER_TIMES = [8 * 60, 12 * 60, 18 * 60, 20 * 60, 22 * 60] as const;
const CARD_LANG_LABEL = { same: t.cardLangSame, tr: t.cardLangTr, bilingual: t.cardLangBilingual } as const;

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { api, baseUrl, unpair } = useConnection();
  const settings = useSettings();
  const [denied, setDenied] = useState(false);

  /** Bildirim ayarını açmadan önce izin ister; verilmezse ayar kapalı kalır. */
  async function withPermission(on: boolean, apply: () => void) {
    if (on && !(await ensurePermission())) {
      setDenied(true);
      return;
    }
    setDenied(false);
    apply();
  }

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

      <Section title={t.languages}>
        <Row label={t.cardLang}>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.cardLang}>
            {CARD_LANG_MODES.map((m) => (
              <Chip
                key={m}
                label={CARD_LANG_LABEL[m]}
                selected={settings.cardLangMode === m}
                onPress={() => settings.setCardLangMode(m)}
              />
            ))}
          </View>
          <Caption tone="muted">{t.cardLangNote}</Caption>
        </Row>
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

      <Section title={t.study}>
        <Row label={t.retention}>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.retention}>
            {RETENTIONS.map((r) => (
              <Chip
                key={r}
                label={formatPercent(r)}
                selected={Math.abs(settings.retention - r) < 0.001}
                onPress={() => settings.setRetention(r)}
              />
            ))}
          </View>
          <Caption tone="muted">{t.retentionNote}</Caption>
        </Row>
        <Row label={t.newPerDay}>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.newPerDay}>
            {NEW_PER_DAY.map((n) => (
              <Chip
                key={n}
                label={String(n)}
                selected={settings.newPerDay === n}
                onPress={() => settings.setNewPerDay(n)}
              />
            ))}
          </View>
        </Row>
      </Section>

      <Section title={t.reminders}>
        <Toggle
          label={t.reviewReminder}
          note={fill(t.reviewReminderNote, { time: formatHm(settings.reminderMin) })}
          value={settings.reviewReminder}
          onChange={(v) => withPermission(v, () => settings.setReviewReminder(v))}
        />
        {settings.reviewReminder && (
          <Row label={t.reminderTime}>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.reminderTime}>
              {REMINDER_TIMES.map((m) => (
                <Chip
                  key={m}
                  label={formatHm(m)}
                  selected={settings.reminderMin === m}
                  onPress={() => settings.setReviewReminder(true, m)}
                />
              ))}
            </View>
          </Row>
        )}
        <Toggle
          label={t.classReminder}
          note={t.classReminderNote}
          value={settings.classReminder}
          onChange={(v) => withPermission(v, () => settings.setClassReminder(v))}
        />
        {denied && (
          <Caption tone="error" accessibilityLiveRegion="polite">
            {t.notifDenied}
          </Caption>
        )}
      </Section>

      <Section title={t.outputs}>
        <Toggle
          label={t.meetingStudy}
          note={t.meetingStudyNote}
          value={settings.meetingStudy}
          onChange={settings.setMeetingStudy}
        />
      </Section>

      <Section title={strings.usage.settingsTitle}>
        <CostRow />
      </Section>

      <Section title={strings.export.title}>
        <ExportActions scope={{ kind: 'all' }} name={strings.export.allName} />
      </Section>

      <Section title={strings.backup.title}>
        <BackupSection />
      </Section>
    </ScrollView>
  );
}

/** Tekrar geçmişi yedeği (S12, Faz 9.3): sunucuya yedekle / sunucudan geri yükle. */
function BackupSection() {
  const tb = strings.backup;
  const api = useConnection((s) => s.api);
  const [last, setLast] = useState<Date | null>(null);
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    void lastBackupAt(localDb).then(setLast);
  }, []);

  async function doBackup() {
    if (!api || busy) {
      if (!api) setMsg({ text: tb.offline, error: true });
      return;
    }
    setBusy('backup');
    setMsg(null);
    try {
      const now = new Date();
      const meta = await backupNow(api, localDb, now);
      setLast(now);
      haptic('correct');
      setMsg({ text: fill(tb.done, { n: meta.counts.card_state }) });
    } catch (e) {
      haptic('error');
      setMsg({
        text: isApiError(e) && (e.kind === 'network' || e.kind === 'timeout') ? tb.offline : tb.failed,
        error: true,
      });
    } finally {
      setBusy(null);
    }
  }

  function confirmRestore() {
    if (!api || busy) {
      if (!api) setMsg({ text: tb.offline, error: true });
      return;
    }
    Alert.alert(tb.restoreTitle, tb.restoreBody, [
      { text: t.cancel, style: 'cancel' },
      {
        text: tb.restoreConfirm,
        onPress: async () => {
          setBusy('restore');
          setMsg(null);
          try {
            const counts = await restoreFromServer(api, localDb);
            haptic('correct');
            setMsg({ text: fill(tb.restored, { n: counts.cardState }) });
          } catch (e) {
            haptic('error');
            const text =
              e instanceof BackupError && e.code === 'unsupported_version'
                ? tb.unsupported
                : isApiError(e) && e.status === 404
                  ? tb.notFound
                  : isApiError(e) && (e.kind === 'network' || e.kind === 'timeout')
                    ? tb.offline
                    : tb.failed;
            setMsg({ text, error: true });
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.row}>
      <Caption tone="muted">{tb.note}</Caption>
      <Caption tone="muted">{last ? fill(tb.last, { at: formatDay(last) }) : tb.never}</Caption>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: busy === 'backup', disabled: busy !== null }}
        disabled={busy !== null}
        onPress={() => void doBackup()}
        style={({ pressed }) => [styles.action, (pressed || busy !== null) && styles.pressed]}
      >
        <UI tone="accent">{busy === 'backup' ? tb.working : tb.now}</UI>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: busy === 'restore', disabled: busy !== null }}
        disabled={busy !== null}
        onPress={confirmRestore}
        style={({ pressed }) => [styles.action, (pressed || busy !== null) && styles.pressed]}
      >
        <UI tone="accent">{busy === 'restore' ? tb.restoring : tb.restore}</UI>
      </Pressable>
      {msg && (
        <Caption tone={msg.error ? 'error' : 'accent'} accessibilityLiveRegion="polite">
          {msg.text}
        </Caption>
      )}
    </View>
  );
}

/** Maliyet (bu ay): kısa özet; dokununca Maliyet ekranı (S7, Faz 7.11). */
function CostRow() {
  const usage = useUsage();
  const u = usage.data;
  const exceeded = u?.budget_exceeded ?? false;
  const spent = u ? formatUsd(u.spent_usd, lang) : '';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/usage')}
      style={({ pressed }) => [styles.action, styles.row, pressed && styles.pressed]}
    >
      {u && (
        <Body tone={exceeded ? 'error' : 'night'}>
          {u.budget_usd === null
            ? fill(strings.usage.summaryUnlimited, { spent })
            : fill(strings.usage.summary, { spent, budget: formatUsd(u.budget_usd, lang) })}
        </Body>
      )}
      {exceeded && <Caption tone="error">{strings.usage.exceededTitle}</Caption>}
      <UI tone="accent">{strings.usage.open}</UI>
    </Pressable>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
