"""API istek ve yanıt modelleri. Mobil TypeScript tipleri bu modellerden (OpenAPI üzerinden)
üretilir: `scripts/gen-api-types.sh`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Mode = Literal["lecture", "meeting"]
SessionStatus = Literal[
    "recording", "uploading", "transcribing", "generating", "verifying", "ready", "partial", "failed"
]


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------------------------------- genel


class Health(BaseModel):
    status: Literal["ok"]
    version: str


class Me(BaseModel):
    device_id: uuid.UUID
    device_name: str
    server_version: str
    providers: dict[str, str]
    limits: dict[str, int]


# --------------------------------------------------------------------------- dersler


class CourseCreate(BaseModel):
    id: uuid.UUID | None = Field(
        default=None, description="İstemci üretebilir (UUIDv7); boşsa sunucu üretir."
    )
    title: str = Field(min_length=1, max_length=120)
    glyph: str | None = Field(default=None, max_length=16)
    default_lang: str = Field(default="tr", max_length=8)
    glossary: list[str] = Field(default_factory=list, max_length=1000)


class CoursePatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    glyph: str | None = Field(default=None, max_length=16)
    default_lang: str | None = Field(default=None, max_length=8)
    glossary: list[str] | None = Field(default=None, max_length=1000)
    archived: bool | None = None


class CourseOut(Out):
    id: uuid.UUID
    title: str
    glyph: str | None
    default_lang: str
    glossary: list[str]
    archived: bool
    created_at: datetime
    updated_at: datetime
    change_seq: int


# --------------------------------------------------------------------------- oturumlar


class SessionPut(BaseModel):
    course_id: uuid.UUID | None = None
    mode: Mode = "lecture"
    title: str | None = Field(default=None, max_length=200)
    live: bool = False
    source_lang: str = Field(default="auto", max_length=8)
    card_lang_mode: Literal["same", "tr", "bilingual"] = "same"
    # Verilmezse derste açık, toplantıda kapalı (README §5.8).
    study_outputs: bool | None = None
    recorded_at: datetime | None = None


class SessionOut(Out):
    id: uuid.UUID
    course_id: uuid.UUID | None
    mode: str
    study_outputs: bool
    title: str | None
    status: SessionStatus
    live: bool
    source_lang: str
    card_lang_mode: str
    recorded_at: datetime | None
    duration_ms: int | None
    expected_segments: int | None
    error: str | None
    stats: dict[str, Any]
    created_at: datetime
    updated_at: datetime
    change_seq: int


class SegmentOut(Out):
    seq: int
    offset_ms: int
    duration_ms: int
    sha256: str
    bytes: int


class ImageOut(Out):
    id: uuid.UUID
    at_ms: int | None
    sha256: str


class BookmarkIn(BaseModel):
    id: uuid.UUID | None = None
    at_ms: int = Field(ge=0)
    note: str | None = Field(default=None, max_length=500)


class BookmarkOut(Out):
    id: uuid.UUID
    at_ms: int
    note: str | None


class NoteIn(BaseModel):
    id: uuid.UUID
    at_ms: int | None = Field(default=None, ge=0)
    text: str = Field(min_length=1)


class NoteOut(Out):
    id: uuid.UUID
    session_id: uuid.UUID
    at_ms: int | None
    text: str
    updated_at: datetime
    change_seq: int


class FinalizeIn(BaseModel):
    expected_segments: int = Field(ge=0)
    duration_ms: int | None = Field(default=None, ge=0)


class StageProgress(BaseModel):
    key: str
    done: int
    total: int


class UsageLine(BaseModel):
    provider: str
    model: str
    calls: int
    input_tokens: int
    output_tokens: int
    cache_read_tokens: int
    audio_seconds: float
    cost_usd: float


class UsageSessionLine(BaseModel):
    session_id: uuid.UUID
    title: str | None  # oturum başlığı, yoksa özet başlığı
    course_id: uuid.UUID | None
    mode: str
    recorded_at: datetime | None
    calls: int
    cost_usd: float


class UsageStageLine(BaseModel):
    key: str  # iş türü (`transcribe`, `cards` …); kuyruk dışı eşzamanlı çağrılar `direct`
    calls: int
    cost_usd: float


class UsageOut(BaseModel):
    month: str
    budget_usd: float | None  # None: sınır yok
    spent_usd: float
    remaining_usd: float | None
    budget_exceeded: bool
    jobs_waiting_for_budget: int
    sessions: int
    by_model: list[UsageLine]
    by_session: list[UsageSessionLine] = []  # pahalıdan ucuza
    by_stage: list[UsageStageLine] = []
    unattributed_usd: float = 0  # oturuma bağlı olmayan (silinmiş oturum, ders sınavı …)


class RegenerateIn(BaseModel):
    target: Literal["summary", "cards", "quiz"]
    instruction: str | None = Field(default=None, max_length=500)


class StatusOut(BaseModel):
    status: SessionStatus
    stages: list[StageProgress]
    regenerating: list[str] = []  # sürmekte olan yeniden üretim hedefleri
    drafts_available: int
    eta_seconds: int | None
    error: str | None


# --------------------------------------------------------------------------- hat çıktıları


class TranscriptSegOut(Out):
    idx: int
    start_ms: int
    end_ms: int
    text: str
    avg_logprob: float | None


class BoardNoteOut(Out):
    id: uuid.UUID
    board_image_id: uuid.UUID
    content_md: str
    latex: list[str]
    uncertain: bool


class SummaryOut(Out):
    session_id: uuid.UUID
    title: str
    tldr: str
    chapters: list[dict[str, Any]]
    key_points: list[dict[str, Any]]
    formulas: list[dict[str, Any]]
    meeting: dict[str, Any] | None
    prompt_version: str
    change_seq: int


class ConceptOut(Out):
    id: uuid.UUID
    session_id: uuid.UUID
    term: str
    definition: str
    example: str | None
    importance: int
    source_ids: list[str]
    change_seq: int


class CardOut(Out):
    id: uuid.UUID
    session_id: uuid.UUID
    concept_id: uuid.UUID | None
    type: str
    front: str
    back: str
    extra: str | None
    bloom: str
    source_ids: list[str]
    covers_bookmark: str | None
    status: str
    origin: str
    version: int
    updated_at: datetime
    change_seq: int


class QuizItemOut(Out):
    id: uuid.UUID
    session_id: uuid.UUID
    type: str
    prompt: str
    options: list[str] | None
    correct_index: int | None
    answer_text: str | None
    explanation: str
    source_ids: list[str]
    status: str
    change_seq: int


class SessionPackage(BaseModel):
    session: SessionOut
    summary: SummaryOut | None
    concepts: list[ConceptOut]
    cards: list[CardOut]
    quiz_items: list[QuizItemOut]
    transcript: list[TranscriptSegOut]
    board_notes: list[BoardNoteOut]
    notes: list[NoteOut]
    bookmarks: list[BookmarkOut]
    segments: list[SegmentOut]
    images: list[ImageOut]


# --------------------------------------------------------------------------- senkron


class Deleted(BaseModel):
    entity: str
    id: uuid.UUID
    change_seq: int


class SyncOut(BaseModel):
    cursor: int
    has_more: bool
    courses: list[CourseOut] = []
    sessions: list[SessionOut] = []
    notes: list[NoteOut] = []
    summaries: list[SummaryOut] = []
    concepts: list[ConceptOut] = []
    cards: list[CardOut] = []
    quiz_items: list[QuizItemOut] = []
    deleted: list[Deleted] = []
