/**
 * Oturum ekranı (README §8.4, §8.5; Faz 4.4, 4.6). Oturum hazır değilse İşleme görünümü: yükleme
 * sürerken ufuk çizgisinde ilerleme ışığı, sonra aşamaların düz listesi (2 s'de bir yoklanır).
 * Hazır olunca senkron çalışır ve Oturum v1 açılır: saat göğü başlığı; Özet, Tanımlar, Kartlar,
 * Döküm. Hepsi telefondaki veriden okunur, internet gerekmez.
 */
import { and, asc, count, desc, eq, ne } from 'drizzle-orm';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isApiError } from '@/api/errors';
import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button, Condensation, Horizon, Markdown, MathText, Slab } from '@/design/components';
import { Body, BodyStrong, Caption, Display, Title, UI } from '@/design/text';
import { color, measure, radius, skyForDate, space, touch, type SkyPalette } from '@/design/tokens';
import { localDb, syncInBackground, useUploads } from '@/features/background';
import { stopAudioClip, useAudioClip } from '@/features/audio/player';
import { loadSessionAudio, type ClipTarget } from '@/features/audio/source';
import { resolveClip, type LocalSegment } from '@/features/audio/clip';
import { useStatusPoll } from '@/features/session/status-poll';
import { hasSeenCondensation, markCondensationSeen } from '@/features/session/condensation-seen';
import {
  buildTimeline,
  isReady,
  readChapters,
  readFormulas,
  readMeeting,
  readSourced,
  sourceStartMs,
  type TimelineEntry,
} from '@/features/session/view';
import { cardFaces, plain } from '@/features/study/faces';
import { sessionUpload } from '@/features/upload/queue';
import { BUDGET_EXCEEDED } from '@/features/usage/usage';
import { fill, formatClock, formatDay, formatPercent, strings } from '@/i18n';
import { BudgetBanner } from '@/screens/shared/budget-banner';
import { ListenButton } from '@/screens/shared/listen-button';

const t = strings.session;
const tp = strings.processing;

type Tab = 'summary' | 'definitions' | 'cards' | 'transcript';
const TABS: Tab[] = ['summary', 'definitions', 'cards', 'transcript'];

type Loaded = {
  row: { session: typeof schema.sessions.$inferSelect; courseTitle: string | null } | null;
  tasks: (typeof schema.uploadTasks.$inferSelect)[];
  cards: number;
};

async function loadSession(id: string): Promise<Loaded> {
  const [s] = await db
    .select({ session: schema.sessions, courseTitle: schema.courses.title })
    .from(schema.sessions)
    .leftJoin(schema.courses, eq(schema.courses.id, schema.sessions.courseId))
    .where(eq(schema.sessions.id, id));
  const tasks = await db.select().from(schema.uploadTasks).where(eq(schema.uploadTasks.sessionId, id));
  const [cardCount] = await db
    .select({ n: count() })
    .from(schema.cards)
    .where(and(eq(schema.cards.sessionId, id), ne(schema.cards.status, 'deleted')));
  const row: {
    session: typeof schema.sessions.$inferSelect;
    courseTitle: string | null;
  } | null = s ?? null;
  return { row, tasks, cards: cardCount?.n ?? 0 };
}

/** `at`: dökümde açılacak an (ms; Derse sor atıfından). */
export function SessionScreen({ id, at }: { id: string; at?: number }) {
  const { height } = useWindowDimensions();
  const live = useLive<Loaded>(['sessions', 'upload_tasks', 'cards', 'courses'], () => loadSession(id), [id], {
    row: null,
    tasks: [],
    cards: 0,
  });
  const sawProcessing = useRef(false);
  const [condensing, setCondensing] = useState(false);

  const row = live.data.row;
  const tasks = live.data.tasks;
  const cards = live.data.cards;
  const ready = !!row && isReady(row.session.status) && sessionUpload(tasks).kind === 'done';

  useEffect(() => {
    if (!live.loaded || !row) return;
    if (!ready) {
      sawProcessing.current = true;
      return;
    }
    if (!sawProcessing.current || cards <= 0) return;
    let alive = true;
    hasSeenCondensation(localDb, id).then((seen) => {
      if (!alive || seen) return;
      void markCondensationSeen(localDb, id);
      setCondensing(true);
    });
    return () => {
      alive = false;
    };
  }, [live.loaded, row, ready, cards, id]);

  if (!live.loaded) return <View style={styles.root} />;
  if (!row) return <NotFound />;
  const s = row.session;
  const sky = skyForDate(s.recordedAt ?? s.createdAt);
  // Kayıtsız oturumda (yalnızca not ya da fotoğraf) süre yazılmaz.
  const meta = s.durationMs
    ? fill(t.meta, { date: formatDay(s.recordedAt ?? s.createdAt), min: Math.round(s.durationMs / 60_000), cards })
    : fill(t.metaQuiet, { date: formatDay(s.recordedAt ?? s.createdAt), cards });
  const header = {
    sky,
    title: s.title ?? strings.archive.untitled,
    course: row.courseTitle,
    courseId: s.courseId,
    meta,
  };
  if (ready) {
    return (
      <View style={styles.root}>
        <SessionContent id={id} header={header} at={at} />
        {condensing && (
          <Condensation
            cardCount={cards}
            horizonY={Math.round(height * 0.22)}
            onComplete={() => setCondensing(false)}
          />
        )}
      </View>
    );
  }
  return <Processing id={id} header={header} status={s.status} tasks={tasks} />;
}

type Header = {
  sky: SkyPalette;
  title: string;
  course: string | null;
  courseId: string | null;
  meta: string;
};

function SkyHeader({ header, showMeta = true }: { header: Header; showMeta?: boolean }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { sky } = header;
  return (
    <LinearGradient
      colors={[sky.top, sky.horizon]}
      style={[styles.sky, { minHeight: height * 0.22, paddingTop: insets.top + space.sm }]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={styles.back}
        hitSlop={space.sm}
      >
        <UI color={sky.text}>{`← ${header.course ?? t.back}`}</UI>
      </Pressable>
      <Display color={sky.text} shrink numberOfLines={2}>
        {header.title}
      </Display>
      {showMeta && <Caption color={sky.text}>{header.meta}</Caption>}
    </LinearGradient>
  );
}

/** Oturumdan çalışmaya geçiş (Faz 6): kartları çalış, testi çöz, dersin sayfası. */
function StudyActions({ id, courseId, content }: { id: string; courseId: string | null; content: Content }) {
  const studyable = content.cards.some((c) => c.status === 'active' || c.status === 'needs_review');
  if (!studyable && content.quiz === 0 && !courseId) return null;
  return (
    <View style={styles.studyActions}>
      {studyable && (
        <Button label={t.study} primary onPress={() => router.push({ pathname: '/study', params: { session: id } })} />
      )}
      {content.quiz > 0 && (
        <Button label={t.quiz} onPress={() => router.push({ pathname: '/quiz', params: { session: id } })} />
      )}
      {(content.segs.length > 0 || content.notes.length > 0 || content.boards.length > 0) && (
        <Button label={t.ask} onPress={() => router.push({ pathname: '/ask', params: { session: id } })} />
      )}
      {courseId && (
        <Button
          label={strings.course.open}
          onPress={() => router.push({ pathname: '/course/[id]', params: { id: courseId } })}
        />
      )}
    </View>
  );
}

// --- İşleme ---------------------------------------------------------------------------------

function Processing({
  id,
  header,
  status,
  tasks,
}: {
  id: string;
  header: Header;
  status: schema.SessionStatus;
  tasks: (typeof schema.uploadTasks.$inferSelect)[];
}) {
  const insets = useSafeAreaInsets();
  const runner = useUploads((s) => s.runner);
  useUploads((s) => s.tick);
  const upload = sessionUpload(tasks);
  const uploaded = upload.kind === 'done';
  const poll = useStatusPoll(id, uploaded);
  const server = poll.data;

  // Sunucuda bitti: senkron özet ve kartları indirir, satır `ready` olunca ekran kendiliğinden döner.
  const done = server && isReady(server.status);
  useEffect(() => {
    if (done) void syncInBackground();
  }, [done]);

  const active = tasks.find((x) => x.state === 'uploading');
  const progress = active ? runner?.progressOf(active.id) : undefined;
  const failed = server?.status === 'failed' || status === 'failed';

  return (
    <View style={styles.root}>
      <SkyHeader header={header} showMeta={false} />
      <Horizon progress={!uploaded ? progress : undefined} busy={uploaded && !failed && !done} />
      <ScrollView contentContainerStyle={[styles.ground, { paddingBottom: insets.bottom + space.xxl }]}>
        <Title>{tp.title}</Title>
        {upload.kind === 'waiting' && <Body tone="attention">{tp.waitingUpload}</Body>}
        {upload.kind === 'uploading' && (
          <Body tone="accent" accessibilityLiveRegion="polite">
            {fill(tp.uploading, {
              p: progress === undefined ? '' : formatPercent(progress),
            }).trim()}
          </Body>
        )}
        {upload.kind === 'failed' && (
          <View style={styles.problem}>
            <Body tone="error">{upload.error}</Body>
            <Button label={tp.retry} primary onPress={() => runner?.retry(id)} style={styles.start} />
          </View>
        )}
        {uploaded && poll.isError && (
          <Body tone="muted">{isApiError(poll.error) && poll.error.retryable ? tp.offline : poll.error.message}</Body>
        )}
        {server && (
          <View style={styles.stages}>
            {server.stages
              // İşi olmayan aşama (sessiz oturumda döküm, fotoğrafsız oturumda tahta) gizlenir;
              // yükleme bitmeden sayılar belli olmadığı için o sırada hepsi görünür.
              .filter((st) => st.total > 0 || server.status === 'uploading')
              .map((st) => {
                const complete = st.total > 0 && st.done >= st.total;
                const label = (tp.stages as Record<string, string>)[st.key] ?? st.key;
                return (
                  <View key={st.key} style={styles.stage}>
                    <UI tone={complete ? 'accent' : st.done > 0 ? 'night' : 'muted'}>{label}</UI>
                    {st.total > 1 && <Caption tone="muted">{`${st.done}/${st.total}`}</Caption>}
                  </View>
                );
              })}
          </View>
        )}
        {/* Bütçe doldu: işler sunucuda bekliyor, hata değil (README §5.11). */}
        {!failed && server?.error === BUDGET_EXCEEDED && <BudgetBanner waiting />}
        {server?.eta_seconds != null && !failed && (
          <Caption tone="muted">
            {fill(tp.eta, {
              n: Math.max(1, Math.round(server.eta_seconds / 60)),
            })}
          </Caption>
        )}
        {failed && (
          <View style={styles.problem}>
            <Body tone="error">{server?.error ?? tp.failed}</Body>
            <Button
              label={tp.retry}
              primary
              onPress={async () => {
                await runner?.reprocess(id);
                void poll.refetch();
              }}
              style={styles.start}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// --- Oturum v1 -------------------------------------------------------------------------------

async function loadContent(id: string) {
  const [summary] = await db.select().from(schema.summaries).where(eq(schema.summaries.sessionId, id));
  const concepts = await db
    .select()
    .from(schema.concepts)
    .where(eq(schema.concepts.sessionId, id))
    .orderBy(desc(schema.concepts.importance), asc(schema.concepts.term));
  const cards = await db
    .select()
    .from(schema.cards)
    .where(and(eq(schema.cards.sessionId, id), ne(schema.cards.status, 'deleted')));
  // Kart başına tek outbox satırı (`card:<id>`): bekleyen gönderim ya da kullanıcı seçimi bekleyen çakışma.
  const edits = new Map<string, 'pending' | 'conflict'>();
  for (const o of await db.select().from(schema.outbox)) {
    if (o.kind !== 'card_edit' && o.kind !== 'card_delete') continue;
    edits.set(o.id.replace(/^card:/, ''), (o.payload as { conflict?: unknown }).conflict ? 'conflict' : 'pending');
  }
  const segs = await db
    .select()
    .from(schema.transcriptSegs)
    .where(eq(schema.transcriptSegs.sessionId, id))
    .orderBy(asc(schema.transcriptSegs.startMs));
  const notes = await db.select().from(schema.notes).where(eq(schema.notes.sessionId, id));
  const boards = await db.select().from(schema.boardNotes).where(eq(schema.boardNotes.sessionId, id));
  const [quiz] = await db
    .select({ n: count() })
    .from(schema.quizItems)
    .where(and(eq(schema.quizItems.sessionId, id), ne(schema.quizItems.status, 'deleted')));
  const audio = await loadSessionAudio(localDb, id);
  const content: Content = {
    summary: summary ?? null,
    concepts,
    cards,
    edits,
    segs,
    notes,
    boards,
    quiz: quiz?.n ?? 0,
    audio,
  };
  return content;
}

type Content = {
  summary: typeof schema.summaries.$inferSelect | null;
  concepts: (typeof schema.concepts.$inferSelect)[];
  cards: (typeof schema.cards.$inferSelect)[];
  edits: Map<string, 'pending' | 'conflict'>;
  segs: (typeof schema.transcriptSegs.$inferSelect)[];
  notes: (typeof schema.notes.$inferSelect)[];
  boards: (typeof schema.boardNotes.$inferSelect)[];
  quiz: number;
  audio: LocalSegment[];
};
const EMPTY: Content = {
  summary: null,
  concepts: [],
  cards: [],
  edits: new Map(),
  segs: [],
  notes: [],
  boards: [],
  quiz: 0,
  audio: [],
};
type Item = { kind: 'text'; key: string; node: React.ReactNode } | TimelineEntry;

function SessionContent({ id, header, at }: { id: string; header: Header; at?: number }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>(at !== undefined ? 'transcript' : 'summary');
  const list = useRef<FlatList<Item>>(null);
  const playingKey = useAudioClip((s) => s.playingKey);
  const playClip = useAudioClip((s) => s.playClip);
  useEffect(() => () => stopAudioClip(), []);
  const live = useLive(
    ['summaries', 'concepts', 'cards', 'outbox', 'transcript_segs', 'notes', 'board_notes', 'quiz_items', 'recordings'],
    () => loadContent(id),
    [id],
    EMPTY,
  );
  // Sekme çubuğu listenin ilk öğesi: `stickyHeaderIndices` onu kayarken üstte tutar.
  const bar: Item = {
    kind: 'text',
    key: '__tabs',
    node: <Tabs tab={tab} onChange={setTab} />,
  };
  const items = [bar, ...(live.loaded ? buildItems(id, tab, live.data) : [])];
  // Atıftan gelindiyse o ana en yakın (öncesindeki son) döküm satırı; bir kez kaydırılır.
  const focus = at !== undefined && tab === 'transcript' ? focusIndex(items, at) : -1;
  const focusKey = focus > 0 ? items[focus].key : null;
  const scrolled = useRef(false);
  useEffect(() => {
    if (focus <= 0 || scrolled.current) return;
    scrolled.current = true;
    requestAnimationFrame(() => list.current?.scrollToIndex({ index: focus, viewPosition: 0.3 }));
  }, [focus]);

  return (
    <FlatList
      ref={list}
      onScrollToIndexFailed={(info) => {
        // Satır yükseklikleri değişken: önce tahmini konuma, sonra tam satıra.
        list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
        setTimeout(() => list.current?.scrollToIndex({ index: info.index, viewPosition: 0.3 }), 120);
      }}
      style={styles.root}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
      data={items}
      keyExtractor={(i) => i.key}
      stickyHeaderIndices={[1]}
      ListHeaderComponent={
        <>
          <SkyHeader header={header} />
          <StudyActions id={id} courseId={header.courseId} content={live.data} />
        </>
      }
      ListHeaderComponentStyle={styles.noGap}
      renderItem={({ item }) =>
        item.kind === 'seg' ? (
          <TranscriptRow
            item={item}
            focused={item.key === focusKey}
            playing={playingKey === `seg:${id}:${item.key}`}
            canPlay={live.data.audio.length > 0}
            onPress={() => {
              const clip = resolveClip(live.data.audio, item.startMs, { leadMs: 0 });
              if (clip) void playClip(`seg:${id}:${item.key}`, clip);
            }}
          />
        ) : item.kind === 'note' || item.kind === 'board' ? (
          <Embedded item={item} />
        ) : item.key === '__tabs' ? (
          item.node
        ) : (
          <View style={styles.block}>{item.node}</View>
        )
      }
    />
  );
}

function focusIndex(items: readonly Item[], at: number): number {
  let best = -1;
  items.forEach((item, i) => {
    const t0 = item.kind === 'seg' ? item.startMs : item.kind === 'note' || item.kind === 'board' ? item.atMs : null;
    if (t0 !== null && t0 <= at) best = i;
  });
  if (best === -1) best = items.findIndex((i) => i.kind === 'seg');
  return best;
}

/** Döküm satırı: yerel ses varsa dokununca o andan itibaren çalar (README §8.5). */
function TranscriptRow({
  item,
  focused,
  playing,
  canPlay,
  onPress,
}: {
  item: Extract<TimelineEntry, { kind: 'seg' }>;
  focused: boolean;
  playing: boolean;
  canPlay: boolean;
  onPress: () => void;
}) {
  const timeText = formatClock(item.startMs);
  const highlight = playing || focused;
  if (!canPlay) {
    return (
      <View style={[styles.seg, focused && styles.focused]}>
        <Caption tone={focused ? 'accent' : 'muted'}>{timeText}</Caption>
        <Body style={styles.segText}>{item.text}</Body>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        playing
          ? fill(strings.audio.stopAt, { at: timeText })
          : `${fill(strings.audio.playAt, { at: timeText })}: ${item.text}`
      }
      accessibilityState={{ selected: playing }}
      onPress={onPress}
      style={({ pressed }) => [styles.seg, highlight && styles.focused, pressed && styles.pressedCard]}
    >
      <Caption tone={highlight ? 'accent' : 'muted'}>{timeText}</Caption>
      <Body style={styles.segText}>{item.text}</Body>
    </Pressable>
  );
}

/** Dökümde gömülü kullanıcı notu (lamba rengi kenar) ve tahta notu (çiy rengi kenar). */
function Embedded({ item }: { item: Extract<TimelineEntry, { kind: 'note' | 'board' }> }) {
  const label = item.kind === 'note' ? t.yourNote : t.board;
  return (
    <View style={styles.seg}>
      <Caption tone="muted">{item.atMs !== null ? formatClock(item.atMs) : ''}</Caption>
      <View style={[styles.embedded, item.kind === 'note' ? styles.noteEdge : styles.boardEdge]}>
        <Caption tone={item.kind === 'note' ? 'attention' : 'accent'}>{label}</Caption>
        {item.kind === 'board' ? <Markdown text={item.text} /> : <Body selectable>{item.text}</Body>}
        {item.kind === 'board' && item.uncertain && <Caption tone="muted">{t.uncertain}</Caption>}
      </View>
    </View>
  );
}

function Tabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const xs = useRef<Partial<Record<Tab, number>>>({});
  return (
    <View style={styles.tabsWrap}>
      <Horizon />
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {TABS.map((k) => (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: k === tab }}
            onLayout={(e) => {
              xs.current[k] = e.nativeEvent.layout.x;
            }}
            onPress={() => {
              onChange(k);
              // Seçilen sekme kenarda yarım kalmasın: bir öncekiyle birlikte görünür olsun.
              const i = TABS.indexOf(k);
              scroll.current?.scrollTo({ x: Math.max(0, (xs.current[TABS[Math.max(0, i - 1)]] ?? 0) - space.lg) });
            }}
            style={[styles.tab, k === tab && styles.tabSelected]}
          >
            <UI tone={k === tab ? 'sky' : 'muted'}>{t.tabs[k]}</UI>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function buildItems(sessionId: string, tab: Tab, c: Content): Item[] {
  const text = (key: string, node: React.ReactNode): Item => ({
    kind: 'text',
    key,
    node,
  });
  switch (tab) {
    case 'summary': {
      if (!c.summary) return [text('empty', <Body tone="muted">{t.noSummary}</Body>)];
      const starts = c.segs.map((s) => s.startMs);
      const chapters = readChapters(c.summary.chapters);
      const points = readSourced(c.summary.keyPoints);
      const formulas = readFormulas(c.summary.formulas);
      const out: Item[] = [text('tldr', <Body>{c.summary.tldr}</Body>)];
      const meeting = readMeeting(c.summary.meeting);
      if (meeting) {
        const section = (key: string, title: string, lines: string[]) => {
          if (!lines.length) return;
          out.push(text(key, <Title>{title}</Title>));
          lines.forEach((line, i) => out.push(text(`${key}${i}`, <Body>{`• ${line}`}</Body>)));
        };
        section(
          'dec',
          t.decisions,
          meeting.decisions.map((d) => d.text),
        );
        section(
          'act',
          t.actions,
          meeting.actions.map((a) => [a.task, a.owner, a.due].filter(Boolean).join(' — ')),
        );
        section(
          'oq',
          t.openQuestions,
          meeting.openQuestions.map((q) => q.text),
        );
      }
      if (chapters.length) {
        out.push(text('ch', <Title>{t.chapters}</Title>));
        chapters.forEach((ch, i) => {
          const at = sourceStartMs(ch.startId, starts);
          out.push(
            text(
              `ch${i}`,
              <View style={styles.chapter}>
                <View style={styles.chapterHead}>
                  <UI tone="muted">{String(i + 1)}</UI>
                  <BodyStrong style={styles.flex}>{ch.title}</BodyStrong>
                  {at !== null && <Caption tone="muted">{formatClock(at)}</Caption>}
                  {at !== null && c.audio.length > 0 && (
                    <ListenButton
                      clipKey={`ch:${sessionId}:${i}`}
                      sessionId={sessionId}
                      target={{ atMs: at } as ClipTarget}
                      compact
                    />
                  )}
                </View>
                {!!ch.summary && <Body tone="muted">{ch.summary}</Body>}
              </View>,
            ),
          );
        });
      }
      if (points.length) {
        out.push(text('kp', <Title>{t.keyPoints}</Title>));
        points.forEach((p, i) => out.push(text(`kp${i}`, <Body>{`• ${p.text}`}</Body>)));
      }
      if (formulas.length) {
        out.push(text('fm', <Title>{t.formulas}</Title>));
        formulas.forEach((f, i) =>
          out.push(
            text(
              `fm${i}`,
              <View style={styles.chapter}>
                <MathText text={f.latex} displayOnly />
                <MathText text={f.meaning} tone="muted" />
              </View>,
            ),
          ),
        );
      }
      return out;
    }
    case 'definitions':
      if (!c.concepts.length) return [text('empty', <Body tone="muted">{t.noConcepts}</Body>)];
      return c.concepts.map((k) =>
        text(
          k.id,
          <View style={[styles.concept, k.importance >= 3 && styles.conceptKey]}>
            <Title>{k.term}</Title>
            <Body>{k.definition}</Body>
            {!!k.example && <Body tone="muted">{`${t.example}: ${k.example}`}</Body>}
          </View>,
        ),
      );
    case 'cards': {
      if (!c.cards.length) return [text('empty', <Body tone="muted">{t.noCards}</Body>)];
      const starts = c.segs.map((s) => s.startMs);
      return c.cards.map((k) => {
        const faces = cardFaces(k);
        const edit = c.edits.get(k.id);
        return text(
          k.id,
          <Pressable
            accessibilityRole="button"
            accessibilityHint={strings.card.longPressHint}
            accessibilityActions={[{ name: 'longpress', label: strings.card.title }]}
            onAccessibilityAction={() => router.push({ pathname: '/card/[id]', params: { id: k.id } })}
            onLongPress={() => router.push({ pathname: '/card/[id]', params: { id: k.id } })}
            style={({ pressed }) => pressed && styles.pressedCard}
          >
            <Slab>
              <MathText text={plain(faces.front)} variant="card" />
              <MathText text={plain(faces.back)} tone="muted" />
              {c.audio.length > 0 && k.sourceIds.length > 0 && (
                <ListenButton
                  clipKey={`card:${k.id}`}
                  sessionId={sessionId}
                  target={{ sourceIds: k.sourceIds }}
                  startsSorted={starts}
                />
              )}
              {k.status === 'needs_review' && <Caption tone="attention">{t.needsReview}</Caption>}
              {edit === 'conflict' && <Caption tone="attention">{strings.card.conflictNote}</Caption>}
              {edit === 'pending' && <Caption tone="muted">{strings.card.pendingNote}</Caption>}
            </Slab>
          </Pressable>,
        );
      });
    }
    case 'transcript': {
      const timeline = buildTimeline(c.segs, c.notes, c.boards);
      if (!timeline.length) return [text('empty', <Body tone="muted">{t.noTranscript}</Body>)];
      return timeline;
    }
  }
}

function NotFound() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, styles.ground, { paddingTop: insets.top + space.xl }]}>
      <Body>{t.notFound}</Body>
      <Button label={t.back} onPress={() => router.replace('/')} style={styles.start} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  pressedCard: { opacity: 0.8 },
  sky: {
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
    gap: space.sm,
    justifyContent: 'flex-end',
  },
  back: {
    minHeight: touch.min,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  ground: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  stages: { gap: space.xs },
  stage: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  problem: { gap: space.md },
  start: { alignSelf: 'flex-start' },
  noGap: { marginBottom: 0 },
  tabsWrap: { backgroundColor: color.night.base },
  studyActions: { gap: space.md, paddingHorizontal: space.lg, paddingTop: space.lg },
  focused: { backgroundColor: color.night.rim },
  tabs: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.sm,
  },
  tab: {
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  tabSelected: { backgroundColor: color.dew },
  block: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  chapter: { gap: space.xs },
  chapterHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  flex: { flex: 1 },
  concept: {
    gap: space.xs,
    paddingLeft: space.md,
    borderLeftWidth: 2,
    borderLeftColor: 'transparent',
  },
  conceptKey: { borderLeftColor: color.lamp },
  seg: {
    flexDirection: 'row',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.xs,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  segText: { flex: 1 },
  embedded: { flex: 1, gap: space.xs, paddingLeft: space.md, borderLeftWidth: 2 },
  noteEdge: { borderLeftColor: color.lamp },
  boardEdge: { borderLeftColor: color.dew },
});
