/**
 * Maliyet ekranı (S7, README §5.11, §8.10; Faz 7.11): bu ayın harcaması, bütçe ve kalan, oturum
 * başına ve aşama başına dağılım. Bütçe dolunca en üstte açık uyarı. Oturuma dokununca oturum
 * sayfası açılır. Veri sunucudan gelir (`GET /v1/usage`); çevrimdışıyken yalnızca not görünür.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Usage } from '@/api/schemas';
import { isApiError } from '@/api/errors';
import { Button, Slab } from '@/design/components';
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { color, space, touch } from '@/design/tokens';
import { budgetLevel, formatMonth, formatUsd, useUsage } from '@/features/usage/usage';
import { fill, formatDay, lang, strings } from '@/i18n';
import { BudgetBanner } from '@/screens/shared/budget-banner';

const t = strings.usage;
const usd = (n: number) => formatUsd(n, lang);

export function UsageScreen() {
  const insets = useSafeAreaInsets();
  const usage = useUsage();
  const u = usage.data;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
      ]}
      refreshControl={
        <RefreshControl refreshing={usage.isRefetching} onRefresh={() => void usage.refetch()} tintColor={color.dew} />
      }
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <UI tone="accent">{t.back}</UI>
      </Pressable>
      <View style={styles.title}>
        <Display shrink>{t.title}</Display>
        {u && <Caption tone="muted">{formatMonth(u.month, lang)}</Caption>}
      </View>

      {!u && usage.isError && (
        <View style={styles.section}>
          <Body tone="muted">
            {isApiError(usage.error) && usage.error.retryable ? t.offline : t.failed}
          </Body>
          <Button label={t.retry} onPress={() => void usage.refetch()} />
        </View>
      )}

      {u && (
        <>
          <BudgetBanner />
          <Totals u={u} />
          <Sessions u={u} />
          {u.by_stage.length > 0 && <Stages u={u} />}
        </>
      )}
      <Caption tone="muted">{t.note}</Caption>
    </ScrollView>
  );
}

function Totals({ u }: { u: Usage }) {
  const level = budgetLevel(u);
  const tone = level === 'exceeded' ? 'error' : level === 'near' ? 'attention' : 'night';
  return (
    <Slab>
      <Line label={t.spent}>
        <Title tone={tone}>{usd(u.spent_usd)}</Title>
      </Line>
      <Line label={t.budget}>
        <Body>{u.budget_usd === null ? t.unlimited : usd(u.budget_usd)}</Body>
      </Line>
      {u.remaining_usd !== null && (
        <Line label={t.remaining}>
          <Body tone={level === 'exceeded' ? 'error' : 'night'}>{usd(u.remaining_usd)}</Body>
        </Line>
      )}
      {level === 'near' && <Caption tone="attention">{t.near}</Caption>}
    </Slab>
  );
}

function Sessions({ u }: { u: Usage }) {
  const empty = u.by_session.length === 0 && u.unattributed_usd <= 0;
  return (
    <View style={styles.section}>
      <Title>{t.sessions}</Title>
      {empty ? (
        <Body tone="muted">{t.noSpend}</Body>
      ) : (
        <Slab>
          {u.by_session.map((s) => (
            <Pressable
              key={s.session_id}
              accessibilityRole="button"
              accessibilityLabel={`${s.title ?? t.untitled}, ${usd(s.cost_usd)}`}
              onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.session_id } })}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <View style={styles.itemText}>
                <UI numberOfLines={2}>{s.title ?? t.untitled}</UI>
                <Caption tone="muted">
                  {s.recorded_at ? formatDay(new Date(s.recorded_at)) : fill(t.calls, { n: s.calls })}
                </Caption>
              </View>
              <UI>{usd(s.cost_usd)}</UI>
            </Pressable>
          ))}
          {u.unattributed_usd > 0 && (
            <View style={styles.item}>
              <View style={styles.itemText}>
                <UI>{t.unattributed}</UI>
                <Caption tone="muted">{t.unattributedNote}</Caption>
              </View>
              <UI>{usd(u.unattributed_usd)}</UI>
            </View>
          )}
        </Slab>
      )}
    </View>
  );
}

function Stages({ u }: { u: Usage }) {
  const names = t.stageNames as Record<string, string>;
  return (
    <View style={styles.section}>
      <Title>{t.stages}</Title>
      <Slab>
        {u.by_stage.map((s) => (
          <View key={s.key} style={styles.item}>
            <View style={styles.itemText}>
              <UI>{names[s.key] ?? s.key}</UI>
              <Caption tone="muted">{fill(t.calls, { n: s.calls })}</Caption>
            </View>
            <UI>{usd(s.cost_usd)}</UI>
          </View>
        ))}
      </Slab>
    </View>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.line}>
      <Caption tone="muted">{label}</Caption>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: { paddingHorizontal: space.lg, gap: space.xl },
  back: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: space.lg },
  pressed: { opacity: 0.7 },
  title: { gap: space.xs },
  section: { gap: space.md },
  line: { gap: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: touch.min },
  itemText: { flex: 1, gap: space.xs },
});
