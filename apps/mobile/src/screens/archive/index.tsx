/**
 * Arşiv (README §8.9, Faz 4.7 + 5.12): üstte arama ve yatay ders filtresi; oturumlar köşesiz
 * katmanlar halinde, en yeni üstte. Katmanın kalınlığı süreyle orantılı, sol kenarı oturumun saat
 * göğü. Sağda durum metni ("Yükleme bekliyor", "Tekrar dene"). Veri telefondan okunur; aşağı
 * çekince senkron çalışır, internet yoksa liste yine görünür. Arama (Faz 7.8) başlık, ders adı ve
 * özetin yanında kartlar, tanımlar ve dökümde tam metin (FTS5); eşleşmeler aramanın altında.
 */
import { count, desc, eq, ne, sql } from 'drizzle-orm';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button, Slab } from '@/design/components';
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, measure, radius, skyForDate, slab, space, touch } from '@/design/tokens';
import { localDb, useUploads, syncInBackground } from '@/features/background';
import { refreshIndex, search, type Hit } from '@/features/search';
import { archiveStatus, layerHeight, matchesQuery, type ArchiveStatus } from '@/features/session/view';
import { studyCounts } from '@/features/study/store';
import { sessionUpload, type UploadTask } from '@/features/upload/queue';
import { fill, formatClock, formatDay, formatPercent, lang, strings } from '@/i18n';
import { BudgetBanner } from '@/screens/shared/budget-banner';
import { Chip } from '@/screens/shared/session-setup';
import { useSettings } from '@/state/settings';

const t = strings.archive;

type Row = {
  id: string;
  title: string | null;
  status: schema.SessionStatus;
  recordedAt: Date | null;
  createdAt: Date;
  durationMs: number | null;
  courseId: string | null;
  courseTitle: string | null;
  tldr: string | null;
};

/** Ders filtresi: bütün oturumlar, derssizler ya da bir ders. */
type Filter = { kind: 'all' } | { kind: 'none' } | { kind: 'course'; id: string };

async function loadRows() {
  const sessions: Row[] = await db
    .select({
      id: schema.sessions.id,
      title: schema.sessions.title,
      status: schema.sessions.status,
      recordedAt: schema.sessions.recordedAt,
      createdAt: schema.sessions.createdAt,
      durationMs: schema.sessions.durationMs,
      courseId: schema.sessions.courseId,
      courseTitle: schema.courses.title,
      tldr: schema.summaries.tldr,
    })
    .from(schema.sessions)
    .leftJoin(schema.courses, eq(schema.courses.id, schema.sessions.courseId))
    .leftJoin(schema.summaries, eq(schema.summaries.sessionId, schema.sessions.id))
    .orderBy(
      desc(sql`coalesce(${schema.sessions.recordedAt}, ${schema.sessions.createdAt})`),
      desc(schema.sessions.createdAt),
    );
  const counts = await db
    .select({ sessionId: schema.cards.sessionId, n: count() })
    .from(schema.cards)
    .where(ne(schema.cards.status, 'deleted'))
    .groupBy(schema.cards.sessionId);
  const tasks = await db.select().from(schema.uploadTasks);
  return {
    sessions,
    cards: new Map(counts.map((c) => [c.sessionId, c.n])),
    tasks,
  };
}

/** Filtre çipleri: yalnızca oturumu olan dersler, ad sırasıyla; derssiz oturum varsa "Derssiz". */
function courseChips(rows: readonly Row[]) {
  const seen = new Map<string, string>();
  let none = false;
  for (const r of rows) {
    if (r.courseId && r.courseTitle) seen.set(r.courseId, r.courseTitle);
    else none = true;
  }
  const courses = [...seen].map(([id, title]) => ({ id, title })).sort((a, b) => a.title.localeCompare(b.title, lang));
  return { courses, none };
}

export function ArchiveScreen() {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const live = useLive(['sessions', 'courses', 'cards', 'summaries', 'upload_tasks'], loadRows, [], {
    sessions: [] as Row[],
    cards: new Map<string, number>(),
    tasks: [] as UploadTask[],
  });
  const newPerDay = useSettings((s) => s.newPerDay);
  const due = useLive(
    ['cards', 'card_state', 'review_logs', 'sessions'],
    async () => (await studyCounts(localDb, new Date(), newPerDay)).today,
    [newPerDay],
    0,
  );
  const runner = useUploads((s) => s.runner);
  useUploads((s) => s.tick); // ilerleme yüzdesi için yeniden çiz
  const syncFailed = useUploads((s) => s.syncFailed);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>({ kind: 'all' });
  const hits = useHits(query, filter);

  async function refresh() {
    setRefreshing(true);
    await syncInBackground();
    setRefreshing(false);
  }

  const { sessions, cards, tasks } = live.data;
  const chips = courseChips(sessions);
  const shown = sessions.filter(
    (r) =>
      (filter.kind === 'all' || (filter.kind === 'none' ? r.courseId === null : r.courseId === filter.id)) &&
      (matchesQuery([r.title, r.courseTitle, r.tldr], query, lang) || hits.sessions.has(r.id)),
  );
  const titles = new Map(sessions.map((r) => [r.id, r.title ?? t.untitled]));
  const filtering = filter.kind !== 'all' || query.trim().length > 0;

  function statusOf(id: string, status: schema.SessionStatus): ArchiveStatus {
    const mine = tasks.filter((x) => x.sessionId === id);
    const active = mine.find((x) => x.state === 'uploading');
    const p = active ? (runner?.progressOf(active.id) ?? null) : null;
    return archiveStatus(status, sessionUpload(mine), p);
  }

  return (
    <FlatList
      style={styles.root}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + space.xl,
          paddingBottom: insets.bottom + space.xxl,
        },
      ]}
      data={shown}
      keyExtractor={(s) => s.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.dew} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Display>{t.title}</Display>
          <View style={styles.actions}>
            {due.data > 0 && (
              <Button label={fill(t.studyDue, { n: due.data })} primary onPress={() => router.push('/study')} />
            )}
            <Button label={t.import} primary={due.data === 0} onPress={() => router.push('/import')} />
            <Button label={t.note} onPress={() => router.push('/note')} />
            <Button label={t.board} onPress={() => router.push('/board')} />
            <Button label={t.settings} onPress={() => router.push('/settings')} />
            {__DEV__ && <Button label={t.dev} onPress={() => router.push('/dev/menu')} />}
          </View>
          {syncFailed && <Caption tone="muted">{t.syncFailed}</Caption>}
          <BudgetBanner />
          {sessions.length > 0 && (
            <>
              <TextInput
                accessibilityLabel={t.search}
                value={query}
                onChangeText={setQuery}
                placeholder={t.searchHint}
                placeholderTextColor={color.chalkMuted}
                returnKeyType="search"
                clearButtonMode="while-editing"
                style={[styles.search, forFontScale(type.ui, fontScale)]}
              />
              {(chips.courses.length > 0 || chips.none) && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  accessibilityLabel={t.filter}
                  contentContainerStyle={styles.chips}
                  style={styles.chipRow}
                >
                  <Chip label={t.all} selected={filter.kind === 'all'} onPress={() => setFilter({ kind: 'all' })} />
                  {chips.courses.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.title}
                      selected={filter.kind === 'course' && filter.id === c.id}
                      onPress={() => setFilter({ kind: 'course', id: c.id })}
                    />
                  ))}
                  {chips.none && (
                    <Chip
                      label={t.noCourse}
                      selected={filter.kind === 'none'}
                      onPress={() => setFilter({ kind: 'none' })}
                    />
                  )}
                </ScrollView>
              )}
              {filter.kind === 'course' && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/course/[id]', params: { id: filter.id } })}
                  style={({ pressed }) => [styles.courseLink, pressed && styles.pressed]}
                >
                  <UI tone="accent">{strings.course.open}</UI>
                </Pressable>
              )}
              {hits.list.length > 0 && (
                <View style={styles.hits}>
                  <Title accessibilityRole="header">{t.hits}</Title>
                  {hits.list.map((h) => (
                    <HitRow key={`${h.kind}:${h.sessionId}:${h.ref}`} hit={h} session={titles.get(h.sessionId) ?? t.untitled} />
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      }
      ListEmptyComponent={live.loaded ? <Caption tone="muted">{filtering ? t.noMatch : t.empty}</Caption> : undefined}
      renderItem={({ item }) => (
        <SessionLayer
          row={item}
          cards={cards.get(item.id) ?? 0}
          status={statusOf(item.id, item.status)}
          onRetry={() => runner?.retry(item.id)}
        />
      )}
    />
  );
}

const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_TABLES = ['sessions', 'summaries', 'cards', 'concepts', 'transcript_segs'];

/** Tam metin eşleşmeleri (en az iki harf). Dizin her aramadan önce tazelenir. */
function useHits(query: string, filter: Filter) {
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query]);
  const courseId = filter.kind === 'all' ? undefined : filter.kind === 'none' ? null : filter.id;
  const live = useLive(
    SEARCH_TABLES,
    async () => {
      if (q.length < 2) return [] as Hit[];
      await refreshIndex(localDb);
      return search(localDb, q, { courseId, limit: 20 });
    },
    [q, courseId],
    [] as Hit[],
  );
  // Sorgu temizlenince eski eşleşmeler gösterilmez.
  const list = query.trim().length < 2 ? [] : live.data;
  return { list, sessions: new Set(list.map((h) => h.sessionId)) };
}

function hitKind(h: Hit): string {
  switch (h.kind) {
    case 'card':
      return t.hitCard;
    case 'concept':
      return t.hitConcept;
    case 'seg':
      return fill(t.hitSeg, { at: formatClock(h.atMs ?? 0) });
    case 'session':
      return t.hitSession;
  }
}

function openHit(h: Hit) {
  if (h.kind === 'card') router.push({ pathname: '/card/[id]', params: { id: h.ref } });
  else if (h.kind === 'seg' && h.atMs !== null)
    router.push({ pathname: '/session/[id]', params: { id: h.sessionId, at: String(h.atMs) } });
  else router.push({ pathname: '/session/[id]', params: { id: h.sessionId } });
}

function HitRow({ hit, session }: { hit: Hit; session: string }) {
  const kind = hitKind(hit);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fill(t.hitLabel, { kind, session, text: hit.snippet })}
      onPress={() => openHit(hit)}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    >
      <Caption tone="muted" numberOfLines={1}>{`${kind} · ${session}`}</Caption>
      <Body numberOfLines={3}>{hit.snippet}</Body>
    </Pressable>
  );
}

function SessionLayer({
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
  const date = [formatDay(when), row.durationMs ? fill(t.minutes, { n: Math.round(row.durationMs / 60_000) }) : null]
    .filter(Boolean)
    .join(' · ');
  const title = row.title ?? t.untitled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${row.courseTitle ?? t.noCourse}, ${date}`}
      onPress={() => router.push({ pathname: '/session/[id]', params: { id: row.id } })}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Slab layer sky={skyForDate(when)} height={layerHeight(row.durationMs)}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Title numberOfLines={2}>{title}</Title>
            <Caption tone="muted" numberOfLines={1}>
              {row.courseTitle ?? t.noCourse}
            </Caption>
            <Caption tone="muted">{date}</Caption>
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
  courseLink: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
  root: { flex: 1, backgroundColor: color.night.base },
  content: {
    padding: space.lg,
    // Katmanlar üst üste: aralarında yalnızca ince bir zemin çizgisi.
    gap: slab.layerGap,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  header: { gap: space.lg, marginBottom: space.lg },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  search: {
    color: color.chalk,
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  // Çip satırı ekran kenarına kadar kayar.
  chipRow: { marginHorizontal: -space.lg },
  chips: { gap: space.sm, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowText: { flex: 1, gap: space.xs },
  retry: { minHeight: touch.min, justifyContent: 'center' },
  hits: { gap: space.sm },
  hit: { minHeight: touch.min, gap: space.xs, paddingVertical: space.xs },
  pressed: { opacity: 0.7 },
});
