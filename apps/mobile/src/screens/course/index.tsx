/**
 * Ders sayfası (README §8.7, Faz 6.6): özet (oturum, kart, bugün, öğrenilen, ortalama hatırlama),
 * Hafıza haritası (Faz 7.12), "Bu dersi çalış", "Karma test oluştur" (S5), "Derse sor" (S11),
 * ders saatleri (S10), oturum listesi ve dışa aktarma (7.9).
 */
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button, Slab } from '@/design/components';
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { color, skyForDate, slab, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { EXAM_COUNTS, EXAM_DEFAULT } from '@/features/quiz/exam';
import { formatHm, sortSlots } from '@/features/schedule/slots';
import { layerHeight } from '@/features/session/view';
import { courseStats, loadCourseMemoryMap } from '@/features/study/store';
import { fill, formatDay, formatPercent, strings } from '@/i18n';
import { ExportActions } from '@/screens/shared/export-actions';
import { Chip } from '@/screens/shared/session-setup';
import { useSettings } from '@/state/settings';

import { MemoryMap } from './memory-map';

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
  const perSession = await db
    .select({ sessionId: schema.quizItems.sessionId, n: sql<number>`count(*)` })
    .from(schema.quizItems)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.quizItems.sessionId))
    .where(and(eq(schema.sessions.courseId, id), ne(schema.quizItems.status, 'deleted')))
    .groupBy(schema.quizItems.sessionId);
  const quizBySession = new Map(perSession.map((r) => [r.sessionId, Number(r.n)]));
  const quiz = perSession.reduce((sum, r) => sum + Number(r.n), 0);
  const canAsk = sessions.length > 0;
  const now = new Date();
  const stats = await courseStats(localDb, id, now, newPerDay, retention);
  const memoryMap = await loadCourseMemoryMap(localDb, id, now, retention);
  return { course, sessions, slots, quiz, quizBySession, canAsk, stats, memoryMap };
}

export function CourseScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const [examOpen, setExamOpen] = useState(false);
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
                <Button label={t.mixedQuiz} onPress={() => setExamOpen((o) => !o)} />
              )}
              {examOpen && data.quiz > 0 && (
                <ExamSetup
                  courseId={id}
                  sessions={data.sessions
                    .filter((s) => (data.quizBySession.get(s.id) ?? 0) > 0)
                    .map((s) => ({ id: s.id, label: s.title ?? formatDay(s.recordedAt ?? s.createdAt) }))}
                />
              )}
              {data.canAsk && (
                <Button label={t.ask} onPress={() => router.push({ pathname: '/ask', params: { course: id } })} />
              )}
            </View>
          </View>

          {data.memoryMap.length > 0 && (
            <View style={styles.section}>
              <Title accessibilityRole="header">{t.memoryMap}</Title>
              <MemoryMap cards={data.memoryMap} />
            </View>
          )}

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

          {data.stats.sessions > 0 && (
            <View style={styles.section}>
              <Title accessibilityRole="header">{strings.export.title}</Title>
              <ExportActions scope={{ kind: 'course', id }} name={data.course.title} note={false} />
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** Karma sınav (S5): oturumlar (varsayılan hepsi) ve soru sayısı. */
function ExamSetup({ courseId, sessions }: { courseId: string; sessions: { id: string; label: string }[] }) {
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null); // null: hepsi
  const [count, setCount] = useState<number>(EXAM_DEFAULT);
  const all = picked === null;
  const chosen = all ? sessions.map((s) => s.id) : sessions.filter((s) => picked.has(s.id)).map((s) => s.id);

  function toggle(sid: string) {
    const next = new Set(all ? [] : picked);
    if (next.has(sid)) next.delete(sid);
    else next.add(sid);
    setPicked(next.size === 0 || next.size === sessions.length ? null : next);
  }

  return (
    <Slab>
      <Caption tone="muted">{t.examSessions}</Caption>
      <View style={styles.chips}>
        <Chip label={t.examAll} selected={all} multi onPress={() => setPicked(null)} />
        {sessions.map((s) => (
          <Chip key={s.id} label={s.label} selected={!all && picked.has(s.id)} multi onPress={() => toggle(s.id)} />
        ))}
      </View>
      <Caption tone="muted">{t.examCount}</Caption>
      <View style={styles.chips}>
        {EXAM_COUNTS.map((n) => (
          <Chip key={n} label={String(n)} selected={count === n} onPress={() => setCount(n)} />
        ))}
      </View>
      <Caption tone="muted">{t.examNote}</Caption>
      <Button
        label={t.examStart}
        primary
        disabled={chosen.length === 0}
        onPress={() =>
          router.push({
            pathname: '/quiz',
            params: { course: courseId, count: String(count), ...(all ? {} : { sessions: chosen.join(',') }) },
          })
        }
      />
    </Slab>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  root: { flex: 1, backgroundColor: color.night.base },
  content: { paddingHorizontal: space.lg, gap: space.xl },
  back: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
  section: { gap: space.md },
  actions: { gap: space.md },
  layers: { gap: slab.layerGap },
});
