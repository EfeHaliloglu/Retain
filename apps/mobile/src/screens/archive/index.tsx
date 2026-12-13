/**
 * Arşiv v1 (README §8.9, Faz 4.7): oturumların düz listesi, en yeni üstte. Sağda durum metni
 * ("Yükleme bekliyor", "Tekrar dene"); katman görünümü, arama ve ders filtresi Faz 5'te.
 * Veri telefondan okunur; aşağı çekince senkron çalışır, internet yoksa liste yine görünür.
 */
import { count, desc, eq, sql } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button, Slab } from '@/design/components';
import { Caption, Display, Title, UI } from '@/design/text';
import { color, measure, skyForDate, space, touch } from '@/design/tokens';
import { useUploads, syncInBackground } from '@/features/background';
import { archiveStatus, type ArchiveStatus } from '@/features/session/view';
import { sessionUpload, type UploadTask } from '@/features/upload/queue';
import { fill, formatDay, formatPercent, strings } from '@/i18n';

const t = strings.archive;

type Row = {
  id: string;
  title: string | null;
  status: schema.SessionStatus;
  recordedAt: Date | null;
  createdAt: Date;
  durationMs: number | null;
  courseTitle: string | null;
};

async function loadRows() {
  const sessions: Row[] = await db
    .select({
      id: schema.sessions.id,
      title: schema.sessions.title,
      status: schema.sessions.status,
      recordedAt: schema.sessions.recordedAt,
      createdAt: schema.sessions.createdAt,
      durationMs: schema.sessions.durationMs,
      courseTitle: schema.courses.title,
    })
    .from(schema.sessions)
    .leftJoin(schema.courses, eq(schema.courses.id, schema.sessions.courseId))
    .orderBy(
      desc(sql`coalesce(${schema.sessions.recordedAt}, ${schema.sessions.createdAt})`),
      desc(schema.sessions.createdAt),
    );
  const counts = await db
    .select({ sessionId: schema.cards.sessionId, n: count() })
    .from(schema.cards)
    .groupBy(schema.cards.sessionId);
  const tasks = await db.select().from(schema.uploadTasks);
  return {
    sessions,
    cards: new Map(counts.map((c) => [c.sessionId, c.n])),
    tasks,
  };
}

export function ArchiveScreen() {
  const insets = useSafeAreaInsets();
  const live = useLive(['sessions', 'courses', 'cards', 'upload_tasks'], loadRows, [], {
    sessions: [] as Row[],
    cards: new Map<string, number>(),
    tasks: [] as UploadTask[],
  });
  const runner = useUploads((s) => s.runner);
  useUploads((s) => s.tick); // ilerleme yüzdesi için yeniden çiz
  const syncFailed = useUploads((s) => s.syncFailed);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    await syncInBackground();
    setRefreshing(false);
  }

  const { sessions, cards, tasks } = live.data;

  function statusOf(id: string, status: schema.SessionStatus): ArchiveStatus {
    const mine = tasks.filter((x) => x.sessionId === id);
    const active = mine.find((x) => x.state === 'uploading');
    const p = active ? (runner?.progressOf(active.id) ?? null) : null;
    return archiveStatus(status, sessionUpload(mine), p);
  }

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + space.xl,
          paddingBottom: insets.bottom + space.xxl,
        },
      ]}
      data={sessions}
      keyExtractor={(s) => s.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.dew} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Display>{t.title}</Display>
          <View style={styles.actions}>
            <Button label={t.import} primary onPress={() => router.push('/import')} />
            <Button label={t.note} onPress={() => router.push('/note')} />
            <Button label={t.board} onPress={() => router.push('/board')} />
            <Button label={t.settings} onPress={() => router.push('/settings')} />
            {__DEV__ && <Button label={t.dev} onPress={() => router.push('/dev/menu')} />}
          </View>
          {syncFailed && <Caption tone="muted">{t.syncFailed}</Caption>}
        </View>
      }
      ListEmptyComponent={live.loaded ? <Caption tone="muted">{t.empty}</Caption> : undefined}
      renderItem={({ item }) => (
        <SessionRow
          row={item}
          cards={cards.get(item.id) ?? 0}
          status={statusOf(item.id, item.status)}
          onRetry={() => runner?.retry(item.id)}
        />
      )}
    />
  );
}

function SessionRow({
  row,
  cards,
  status,
  onRetry,
}: {
  row: Row;
  cards: number;
  status: ArchiveStatus;
  onRetry: () => void;
}) {
  const when = row.recordedAt ?? row.createdAt;
  const meta = [
    row.courseTitle ?? t.noCourse,
    formatDay(when),
    row.durationMs ? fill(t.minutes, { n: Math.round(row.durationMs / 60_000) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/session/[id]', params: { id: row.id } })}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Slab sky={skyForDate(when)}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Title numberOfLines={2}>{row.title ?? t.untitled}</Title>
            <Caption tone="muted">{meta}</Caption>
          </View>
          <StatusText status={status} cards={cards} onRetry={onRetry} />
        </View>
      </Slab>
    </Pressable>
  );
}

function StatusText({ status, cards, onRetry }: { status: ArchiveStatus; cards: number; onRetry: () => void }) {
  switch (status.kind) {
    case 'ready':
      return <Caption tone="muted">{fill(t.cards, { n: cards })}</Caption>;
    case 'waiting':
      return <Caption tone="attention">{t.waiting}</Caption>;
    case 'uploading':
      return (
        <Caption tone="accent">
          {fill(t.uploading, {
            p: status.progress === null ? '' : formatPercent(status.progress),
          }).trim()}
        </Caption>
      );
    case 'processing':
      return <Caption tone="accent">{t.processing}</Caption>;
    case 'failed':
      return <Caption tone="error">{t.failed}</Caption>;
    case 'retry':
      return (
        <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={space.md} style={styles.retry}>
          <UI tone="attention">{t.retry}</UI>
        </Pressable>
      );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: {
    padding: space.lg,
    gap: space.md,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  header: { gap: space.lg, marginBottom: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowText: { flex: 1, gap: space.xs },
  retry: { minHeight: touch.min, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
