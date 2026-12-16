/**
 * Bütçe aşımı uyarısı (README §5.11, Faz 7.11): aylık AI bütçesi dolunca yeni işler bekletilir ve
 * bu uygulamada açıkça görünmelidir. Arşivin başında ve bekleyen oturumun İşleme görünümünde
 * durur; dokununca Maliyet ekranı açılır. Bütçe dolmamışsa ve `waiting` yoksa hiçbir şey çizmez.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Body, BodyStrong, Caption, UI } from '@/design/text';
import { color, radius, space, touch } from '@/design/tokens';
import { useUsage } from '@/features/usage/usage';
import { fill, strings } from '@/i18n';

const t = strings.usage;

/** `waiting`: bu oturumun işleri sunucuda bütçe yüzünden bekliyor (`status.error`). */
export function BudgetBanner({ waiting = false }: { waiting?: boolean }) {
  const usage = useUsage();
  const exceeded = usage.data?.budget_exceeded ?? false;
  if (!exceeded && !waiting) return null;
  const jobs = usage.data?.jobs_waiting_for_budget ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      onPress={() => router.push('/usage')}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <BodyStrong tone="attention">{t.exceededTitle}</BodyStrong>
        <Body>{waiting ? t.sessionWaiting : t.exceededBody}</Body>
        {!waiting && jobs > 0 && <Caption tone="muted">{fill(t.waitingJobs, { n: jobs })}</Caption>}
      </View>
      <UI tone="accent">{t.open}</UI>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: space.sm,
    padding: space.lg,
    minHeight: touch.min,
    borderRadius: radius.slab,
    borderLeftWidth: 3,
    borderLeftColor: color.lamp,
    backgroundColor: color.night.rim,
  },
  text: { gap: space.xs },
  pressed: { opacity: 0.7 },
});
