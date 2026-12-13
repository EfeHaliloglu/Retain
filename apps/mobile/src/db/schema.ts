/**
 * Yerel veritabanı (README §6.2, Faz 3.11). Değişince `npx drizzle-kit generate` ile migration
 * üretilir (`drizzle/`), uygulama açılışta uygular (`client.ts`).
 *
 * Sahiplik (§6.5): sunucudan senkronlanan içerik (courses … quiz_items, cards, notes) sunucunundur
 * ve `change_seq` taşır; tekrar durumu (`card_state`, `review_logs`), test denemeleri, ders
 * programı ve yerel kayıt dosyaları yalnızca telefondadır.
 * Zamanlar Unix ms (`timestamp_ms`), listeler JSON metin.
 */
import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' });
const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>();
const bool = (name: string) => integer(name, { mode: 'boolean' });
/** Telefondan sunucuya giden dosya ve kayıtların yükleme durumu (§6.4). */
export type UploadState = 'pending' | 'uploading' | 'uploaded' | 'failed';
const uploadState = () => text('upload_state').$type<UploadState>().notNull().default('pending');

// --- Sunucudan senkronlanan içerik ------------------------------------------------------------

export const courses = sqliteTable('courses', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  defaultLang: text('default_lang').notNull(),
  glossary: json<string[]>('glossary')
    .notNull()
    .default(sql`'[]'`),
  glyph: text('glyph'),
  archived: bool('archived').notNull().default(false),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  changeSeq: integer('change_seq').notNull().default(0),
});

export type SessionStatus =
  'recording' | 'uploading' | 'transcribing' | 'generating' | 'verifying' | 'ready' | 'partial' | 'failed';

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'set null' }),
    title: text('title'),
    mode: text('mode').notNull(),
    sourceLang: text('source_lang').notNull(),
    cardLangMode: text('card_lang_mode').notNull(),
    /** Kart ve test üretilsin mi (toplantıda varsayılan kapalı, README §5.8). */
    studyOutputs: bool('study_outputs').notNull().default(true),
    status: text('status').$type<SessionStatus>().notNull(),
    live: bool('live').notNull().default(false),
    recordedAt: ts('recorded_at'),
    durationMs: integer('duration_ms'),
    expectedSegments: integer('expected_segments'),
    error: text('error'),
    stats: json<Record<string, unknown>>('stats')
      .notNull()
      .default(sql`'{}'`),
    createdAt: ts('created_at').notNull(),
    updatedAt: ts('updated_at').notNull(),
    changeSeq: integer('change_seq').notNull().default(0),
    /** Oturum paketinin (döküm, tahta notları) alındığı `change_seq`; farklıysa yeniden alınır. */
    packageSeq: integer('package_seq'),
  },
  (t) => [index('sessions_course_idx').on(t.courseId, t.recordedAt)],
);

const sessionRef = () =>
  text('session_id')
    .notNull()
    .references(() => sessions.id, { onDelete: 'cascade' });

export const transcriptSegs = sqliteTable(
  'transcript_segs',
  {
    sessionId: sessionRef(),
    idx: integer('idx').notNull(),
    startMs: integer('start_ms').notNull(),
    endMs: integer('end_ms').notNull(),
    text: text('text').notNull(),
    avgLogprob: real('avg_logprob'),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.idx] })],
);

export const concepts = sqliteTable(
  'concepts',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    term: text('term').notNull(),
    definition: text('definition').notNull(),
    example: text('example'),
    importance: integer('importance').notNull(),
    sourceIds: json<string[]>('source_ids').notNull(),
    changeSeq: integer('change_seq').notNull().default(0),
  },
  (t) => [index('concepts_session_idx').on(t.sessionId)],
);

export const summaries = sqliteTable('summaries', {
  sessionId: text('session_id')
    .primaryKey()
    .references(() => sessions.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  tldr: text('tldr').notNull(),
  chapters: json<Record<string, unknown>[]>('chapters').notNull(),
  keyPoints: json<Record<string, unknown>[]>('key_points').notNull(),
  formulas: json<Record<string, unknown>[]>('formulas').notNull(),
  meeting: json<Record<string, unknown> | null>('meeting'),
  promptVersion: text('prompt_version').notNull(),
  changeSeq: integer('change_seq').notNull().default(0),
});

export const quizItems = sqliteTable(
  'quiz_items',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    type: text('type').notNull(),
    prompt: text('prompt').notNull(),
    options: json<string[] | null>('options'),
    correctIndex: integer('correct_index'),
    answerText: text('answer_text'),
    explanation: text('explanation').notNull(),
    sourceIds: json<string[]>('source_ids').notNull(),
    status: text('status').notNull(),
    changeSeq: integer('change_seq').notNull().default(0),
  },
  (t) => [index('quiz_items_session_idx').on(t.sessionId)],
);

export const cards = sqliteTable(
  'cards',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    conceptId: text('concept_id'),
    type: text('type').notNull(),
    front: text('front').notNull(),
    back: text('back').notNull(),
    extra: text('extra'),
    bloom: text('bloom').notNull(),
    origin: text('origin').notNull(),
    coversBookmark: text('covers_bookmark'),
    sourceIds: json<string[]>('source_ids').notNull(),
    status: text('status').notNull(),
    version: integer('version').notNull(),
    updatedAt: ts('updated_at').notNull(),
    changeSeq: integer('change_seq').notNull().default(0),
    /** Yerel düzenleme `outbox`'ta bekliyor: senkron bu kartın sunucu halini üstüne yazmaz. */
    localEditPending: bool('local_edit_pending').notNull().default(false),
  },
  (t) => [index('cards_session_idx').on(t.sessionId)],
);

export const notes = sqliteTable(
  'notes',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    atMs: integer('at_ms'),
    text: text('text').notNull(),
    uploadState: uploadState(),
    updatedAt: ts('updated_at').notNull(),
    changeSeq: integer('change_seq').notNull().default(0),
  },
  (t) => [index('notes_session_idx').on(t.sessionId)],
);

// --- Yalnızca telefonda ----------------------------------------------------------------------

/**
 * Kartın tekrar durumu (Faz 6.1). Kurulu `ts-fsrs` (6.x, FSRS-7) kartı `fsrs` sütununda olduğu gibi
 * JSON durur; kütüphane alan eklese ya da değiştirse migration gerekmez. Sorgu için gerekenler
 * (`due`, `state`, `reps`, `lapses`, `last_review`) ayrıca sütunda. Kart sunucuda silinince satır
 * 30 gün `deleted_at` ile çöp kutusunda kalır (§6.5); bu yüzden `cards`'a yabancı anahtar yok.
 */
export const cardState = sqliteTable(
  'card_state',
  {
    cardId: text('card_id').primaryKey(),
    due: ts('due').notNull(),
    /** ts-fsrs `State`: 0 New, 1 Learning, 2 Review, 3 Relearning. */
    state: integer('state').notNull(),
    reps: integer('reps').notNull(),
    lapses: integer('lapses').notNull(),
    lastReview: ts('last_review'),
    fsrs: json<Record<string, unknown>>('fsrs').notNull(),
    deletedAt: ts('deleted_at'),
  },
  (t) => [index('card_state_due_idx').on(t.due)],
);

/**
 * Tekrar geçmişi. `fsrs`: ts-fsrs `revlog` (derecelendirmeden ÖNCEKİ bellek durumu + derece).
 * `rating`: 1 Tekrar, 2 Zor, 3 İyi, 4 Kolay. `state`: derecelendirmeden önceki durum (0 ise kart ilk
 * kez görüldü; günlük yeni kart sayımı buna bakar).
 */
export const reviewLogs = sqliteTable(
  'review_logs',
  {
    id: text('id').primaryKey(),
    cardId: text('card_id').notNull(),
    rating: integer('rating').notNull(),
    state: integer('state').notNull(),
    reviewedAt: ts('reviewed_at').notNull(),
    fsrs: json<Record<string, unknown>>('fsrs').notNull(),
  },
  (t) => [index('review_logs_card_idx').on(t.cardId, t.reviewedAt), index('review_logs_time_idx').on(t.reviewedAt)],
);

export const quizAttempts = sqliteTable(
  'quiz_attempts',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    itemId: text('item_id').notNull(),
    /** Seçilen şık (çoktan seçmeli) veya yazılan cevap. */
    chosen: text('chosen').notNull(),
    correct: bool('correct').notNull(),
    answeredAt: ts('answered_at').notNull(),
  },
  (t) => [index('quiz_attempts_item_idx').on(t.itemId)],
);

export const recordings = sqliteTable(
  'recordings',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    seq: integer('seq').notNull(),
    uri: text('uri').notNull(),
    offsetMs: integer('offset_ms').notNull(),
    durationMs: integer('duration_ms').notNull(),
    sha256: text('sha256').notNull(),
    /** Sunucuya gönderilecek içerik türü (`audio/aac` kayıt parçası, içe aktarmada dosyanınki). */
    mimeType: text('mime_type').notNull().default('audio/aac'),
    uploadState: uploadState(),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
  },
  (t) => [uniqueIndex('recordings_session_seq_idx').on(t.sessionId, t.seq)],
);

/**
 * Yükleme kuyruğu (§6.4, Faz 4.3). Durum makinesi `src/features/upload/queue.ts`; satırlar
 * uygulama kapanınca da kalır. Ses görevlerinin dosyası `recordings`'te (`session_id`, `seq`).
 */
export const uploadTasks = sqliteTable(
  'upload_tasks',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    kind: text('kind').$type<import('@/features/upload/queue').TaskKind>().notNull(),
    /** Ses parçasında `seq`; not ve işaret listesinde sürüm (her değişiklikte artar). */
    seq: integer('seq').notNull().default(0),
    /** Fotoğraf görevinde `board_photos.id`. */
    ref: text('ref'),
    state: text('state').$type<'pending' | 'uploading' | 'uploaded' | 'failed'>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAt: integer('next_at'),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('upload_tasks_session_idx').on(t.sessionId), index('upload_tasks_state_idx').on(t.state)],
);

export const boardPhotos = sqliteTable(
  'board_photos',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    uri: text('uri').notNull(),
    /** Kayıt sırasındaki an; bağımsız (yalnızca fotoğraf) oturumda `null`. */
    atMs: integer('at_ms'),
    uploadState: uploadState(),
  },
  (t) => [index('board_photos_session_idx').on(t.sessionId)],
);

export const bookmarks = sqliteTable(
  'bookmarks',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    atMs: integer('at_ms').notNull(),
    note: text('note'),
    uploadState: uploadState(),
  },
  (t) => [index('bookmarks_session_idx').on(t.sessionId)],
);

/** Tahta notları (görsel modelin fotoğraftan çıkardığı Markdown). Senkron akışında yok; oturum
 * paketinden dökümle birlikte gelir (README §8.5, Faz 5.10). */
export const boardNotes = sqliteTable(
  'board_notes',
  {
    id: text('id').primaryKey(),
    sessionId: sessionRef(),
    boardImageId: text('board_image_id').notNull(),
    contentMd: text('content_md').notNull(),
    latex: json<string[]>('latex').notNull(),
    uncertain: bool('uncertain').notNull().default(false),
    /** Fotoğrafın kayıttaki anı; bağımsız fotoğrafta `null`. */
    atMs: integer('at_ms'),
  },
  (t) => [index('board_notes_session_idx').on(t.sessionId)],
);

/** Ders programı (S10). `weekday`: 1 Pazartesi … 7 Pazar; dakikalar gün başından. */
export const scheduleSlots = sqliteTable('schedule_slots', {
  id: text('id').primaryKey(),
  courseId: text('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  weekday: integer('weekday').notNull(),
  startMin: integer('start_min').notNull(),
  endMin: integer('end_min').notNull(),
  remind: bool('remind').notNull().default(true),
});

/** Derse sor geçmişi (S11). */
export const askHistory = sqliteTable(
  'ask_history',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    answerMd: text('answer_md').notNull(),
    /** `{source_id, session_id, start_ms}[]` (S11); yapı `features/ask/store.ts`'te doğrulanır. */
    citations: json<{ source_id: string; session_id: string; start_ms: number | null }[]>('citations').notNull(),
    askedAt: ts('asked_at').notNull(),
  },
  (t) => [index('ask_history_course_idx').on(t.courseId, t.askedAt)],
);

/** Sunucuya gidecek değişiklikler (kart düzenleme/silme; `base_version` ile, §6.5). */
export const outbox = sqliteTable('outbox', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(),
  payload: json<Record<string, unknown>>('payload').notNull(),
  createdAt: ts('created_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
});

/** Senkron imleci gibi küçük anahtar/değerler. */
export const syncMeta = sqliteTable('sync_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
