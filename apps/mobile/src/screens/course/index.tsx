/**
 * Ders sayfası (README §8.7, Faz 6.6): özet (oturum, kart, bugün, öğrenilen, ortalama hatırlama),
 * "Bu dersi çalış", "Karma test oluştur" (S5), ders saatleri (S10) ve oturum listesi. Hafıza
 * haritası (Could) ve "Derse sor" (S11) sonraki fazlarda.
 */
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button, Slab } from '@/design/components';
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { color, skyForDate, slab, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { formatHm, sortSlots } from '@/features/schedule/slots';
import { layerHeight } from '@/features/session/view';
import { courseStats } from '@/features/study/store';
import { fill, formatDay, formatPercent, strings } from '@/i18n';
import { useSettings } from '@/state/settings';

const t = strings.course;

async function loadCourse(id: string, newPerDay: number, retention: number) {
  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.id, id));
  if (!course) return null;
  const sessions = await db
    .select({
      id: schema.sessions.id,
      title: schema.sessions.title,
      recordedAt: schema.sessions.recordedAt,
      createdAt: schema.sessions.createdAt,
      durationMs: schema.sessions.durationMs,
    })
    .from(schema.sessions)
    .where(eq(schema.sessions.courseId, id))
    .orderBy(desc(sql`coalesce(${schema.sessions.recordedAt}, ${schema.sessions.createdAt})`));
  const slots = sortSlots(await db.select().from(schema.scheduleSlots).where(eq(schema.scheduleSlots.courseId, id)));
  const [quiz] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.quizItems)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.quizItems.sessionId))
    .where(and(eq(schema.sessions.courseId, id), ne(schema.quizItems.status, 'deleted')));
  const stats = await courseStats(localDb, id, new Date(), newPerDay, retention);
  return { course, sessions, slots, quiz: Number(quiz?.n ?? 0), stats };
}

export function CourseScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const newPerDay = useSettings((s) => s.newPerDay);
  const retention = useSettings((s) => s.retention);
  const live = useLive(
    ['courses', 'sessions', 'cards', 'card_state', 'review_logs', 'quiz_items', 'schedule_slots'],
    () => loadCourse(id, newPerDay, retention),
    [id, newPerDay, retention],
    null,
  );
  if (!live.loaded) return <View style={styles.root} />;
  const data = live.data;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <UI tone="accent">{`← ${t.back}`}</UI>
      </Pressable>
      {!data ? (
        <Body tone="muted">{t.notFound}</Body>
      ) : (
        <>
          <Display shrink numberOfLines={2}>
            {data.course.title}
          </Display>

          <View style={styles.section}>
            <Title accessibilityRole="header">{t.stats}</Title>
            <Slab>
              <Body>
                {[
                  fill(t.statSessions, { n: data.stats.sessions }),
                  fill(t.statCards, { n: data.stats.cards }),
                ].join(' · ')}
              </Body>
              <Body tone={data.stats.due > 0 ? 'attention' : 'muted'}>{fill(t.statDue, { n: data.stats.due })}</Body>
              <Body tone="muted">{fill(t.statLearned, { n: data.stats.learned })}</Body>
              {data.stats.recall !== null && (
                <Body tone="muted">{fill(t.statRecall, { p: formatPercent(data.stats.recall) })}</Body>
              )}
            </Slab>
            <View style={styles.actions}>
              {data.stats.due > 0 && (
                <Button
                  label={t.study}
                  primary
                  onPress={() => router.push({ pathname: '/study', params: { course: id } })}
                />
              )}
              {data.quiz > 0 && (
                <Button label={t.mixedQuiz} onPress={() => router.push({ pathname: '/quiz', params: { course: id } })} />
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Title accessibilityRole="header">{t.times}</Title>
            {data.slots.length === 0 ? (
              <Caption tone="muted">{t.noTimes}</Caption>
            ) : (
              data.slots.map((s) => (
                <Body key={s.id}>
                  {`${strings.schedule.days[s.weekday - 1]} ${formatHm(s.startMin)}–${formatHm(s.endMin)}`}
                </Body>
              ))
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/schedule')}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <UI tone="accent">{t.editTimes}</UI>
            </Pressable>
          </View>

          <View style={styles.section}>
            <Title accessibilityRole="header">{t.sessions}</Title>
            <View style={styles.layers}>
              {data.sessions.map((s) => {
                const when = s.recordedAt ?? s.createdAt;
                const title = s.title ?? strings.archive.untitled;
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${title}, ${formatDay(when)}`}
                    onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.id } })}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Slab layer sky={skyForDate(when)} height={layerHeight(s.durationMs)}>
                      <Title numberOfLines={2}>{title}</Title>
                      <Caption tone="muted">{formatDay(when)}</Caption>
                    </Slab>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: { paddingHorizontal: space.lg, gap: space.xl },
  back: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
  section: { gap: space.md },
  actions: { gap: space.md },
  layers: { gap: slab.layerGap },
});
