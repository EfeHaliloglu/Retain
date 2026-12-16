/**
 * Çalışma zamanı doğrulaması (Faz 3.12): telefona kalıcı yazılan veya akışı yöneten yanıtlar
 * `zod` ile denetlenir. Şemalar üretilmiş tiplere bağlıdır (`satisfies z.ZodType<…>`); sunucu
 * sözleşmesi değişip tipler yeniden üretilince burası derlenmez, böylece kopya kaymaz.
 */
import { z } from 'zod';

import type { components } from './schema';

type S = components['schemas'];

const json = z.record(z.string(), z.unknown());

export const meSchema = z.object({
  device_id: z.string(),
  device_name: z.string(),
  limits: z.record(z.string(), z.number()),
  providers: z.record(z.string(), z.string()),
  server_version: z.string(),
}) satisfies z.ZodType<S['Me']>;

export const sessionStatuses = [
  'recording',
  'uploading',
  'transcribing',
  'generating',
  'verifying',
  'ready',
  'partial',
  'failed',
] as const;

const courseSchema = z.object({
  archived: z.boolean(),
  change_seq: z.number(),
  created_at: z.string(),
  default_lang: z.string(),
  glossary: z.array(z.string()),
  glyph: z.string().nullable(),
  id: z.string(),
  title: z.string(),
  updated_at: z.string(),
}) satisfies z.ZodType<S['CourseOut']>;

const sessionSchema = z.object({
  card_lang_mode: z.string(),
  change_seq: z.number(),
  course_id: z.string().nullable(),
  created_at: z.string(),
  duration_ms: z.number().nullable(),
  error: z.string().nullable(),
  expected_segments: z.number().nullable(),
  id: z.string(),
  live: z.boolean(),
  mode: z.string(),
  recorded_at: z.string().nullable(),
  source_lang: z.string(),
  stats: json,
  status: z.enum(sessionStatuses),
  study_outputs: z.boolean(),
  title: z.string().nullable(),
  updated_at: z.string(),
}) satisfies z.ZodType<S['SessionOut']>;

export const cardSchema = z.object({
  back: z.string(),
  bloom: z.string(),
  change_seq: z.number(),
  concept_id: z.string().nullable(),
  covers_bookmark: z.string().nullable(),
  extra: z.string().nullable(),
  front: z.string(),
  id: z.string(),
  origin: z.string(),
  session_id: z.string(),
  source_ids: z.array(z.string()),
  status: z.string(),
  type: z.string(),
  updated_at: z.string(),
  version: z.number(),
}) satisfies z.ZodType<S['CardOut']>;

const conceptSchema = z.object({
  change_seq: z.number(),
  definition: z.string(),
  example: z.string().nullable(),
  id: z.string(),
  importance: z.number(),
  session_id: z.string(),
  source_ids: z.array(z.string()),
  term: z.string(),
}) satisfies z.ZodType<S['ConceptOut']>;

const quizItemSchema = z.object({
  answer_text: z.string().nullable(),
  change_seq: z.number(),
  correct_index: z.number().nullable(),
  explanation: z.string(),
  id: z.string(),
  options: z.array(z.string()).nullable(),
  prompt: z.string(),
  session_id: z.string(),
  source_ids: z.array(z.string()),
  status: z.string(),
  type: z.string(),
}) satisfies z.ZodType<S['QuizItemOut']>;

const summarySchema = z.object({
  change_seq: z.number(),
  chapters: z.array(json),
  formulas: z.array(json),
  key_points: z.array(json),
  meeting: json.nullable(),
  prompt_version: z.string(),
  session_id: z.string(),
  title: z.string(),
  tldr: z.string(),
}) satisfies z.ZodType<S['SummaryOut']>;

const noteSchema = z.object({
  at_ms: z.number().nullable(),
  change_seq: z.number(),
  id: z.string(),
  session_id: z.string(),
  text: z.string(),
  updated_at: z.string(),
}) satisfies z.ZodType<S['NoteOut']>;

export const syncSchema = z.object({
  cards: z.array(cardSchema),
  concepts: z.array(conceptSchema),
  courses: z.array(courseSchema),
  cursor: z.number(),
  deleted: z.array(z.object({ change_seq: z.number(), entity: z.string(), id: z.string() })),
  has_more: z.boolean(),
  notes: z.array(noteSchema),
  quiz_items: z.array(quizItemSchema),
  sessions: z.array(sessionSchema),
  summaries: z.array(summarySchema),
}) satisfies z.ZodType<S['SyncOut']>;

/** Eşleştirme QR'ı (`python -m app.cli pair`): `{"v":1,"url":"…","token":"…"}`. */
export const pairingPayloadSchema = z.object({
  v: z.literal(1),
  url: z.url({ protocol: /^https?$/ }),
  token: z.string().min(20),
});
export type PairingPayload = z.infer<typeof pairingPayloadSchema>;

export type SyncPage = z.infer<typeof syncSchema>;

/** İşleme ekranının 2 saniyede bir yokladığı durum (README §8.4). */
export const statusSchema = z.object({
  drafts_available: z.number(),
  error: z.string().nullable(),
  eta_seconds: z.number().nullable(),
  regenerating: z.array(z.string()).default([]),
  stages: z.array(z.object({ done: z.number(), key: z.string(), total: z.number() })),
  status: z.enum(sessionStatuses),
}) satisfies z.ZodType<S['StatusOut']>;
export type SessionStatusOut = z.infer<typeof statusSchema>;

/** Oturum paketinden yalnızca döküm: senkron akışında yok, oturum hazır olunca bir kez çekilir. */
export const packageSchema = z.object({
  transcript: z.array(
    z.object({
      avg_logprob: z.number().nullable(),
      end_ms: z.number(),
      idx: z.number(),
      start_ms: z.number(),
      text: z.string(),
    }),
  ),
  board_notes: z.array(
    z.object({
      id: z.string(),
      board_image_id: z.string(),
      content_md: z.string(),
      latex: z.array(z.string()),
      uncertain: z.boolean(),
    }),
  ),
  images: z.array(z.object({ id: z.string(), at_ms: z.number().nullable(), sha256: z.string() })),
}) satisfies z.ZodType<Pick<S['SessionPackage'], 'transcript' | 'board_notes' | 'images'>>;
export type SessionPackage = z.infer<typeof packageSchema>;

/** `PUT /v1/sessions/{id}` ve `finalize` yanıtı. */
export { sessionSchema };

/** `GET /v1/usage`: aylık maliyet özeti (S7, Faz 7.11). Bütçe `null`: sınır yok. */
export const usageSchema = z.object({
  budget_exceeded: z.boolean(),
  budget_usd: z.number().nullable(),
  by_model: z.array(
    z.object({
      audio_seconds: z.number(),
      cache_read_tokens: z.number(),
      calls: z.number(),
      cost_usd: z.number(),
      input_tokens: z.number(),
      model: z.string(),
      output_tokens: z.number(),
      provider: z.string(),
    }),
  ),
  by_session: z.array(
    z.object({
      calls: z.number(),
      cost_usd: z.number(),
      course_id: z.string().nullable(),
      mode: z.string(),
      recorded_at: z.string().nullable(),
      session_id: z.string(),
      title: z.string().nullable(),
    }),
  ),
  by_stage: z.array(z.object({ calls: z.number(), cost_usd: z.number(), key: z.string() })),
  jobs_waiting_for_budget: z.number(),
  month: z.string(),
  remaining_usd: z.number().nullable(),
  sessions: z.number(),
  spent_usd: z.number(),
  unattributed_usd: z.number(),
}) satisfies z.ZodType<S['UsageOut']>;
export type Usage = z.infer<typeof usageSchema>;
