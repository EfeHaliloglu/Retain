"""Veri modeli (README §4.1). Bütün kimlikler UUIDv7; oturum, segment ve fotoğraf kimliklerini
istemci üretir. `change_seq` taşıyan tablolar senkronla telefona gider (`GET /v1/sync`)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    Sequence,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.ids import uuid7

CHANGE_SEQ = Sequence("change_seq", metadata=Base.metadata)


def _pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)


def _change_seq() -> Mapped[int]:
    return mapped_column(
        BigInteger,
        server_default=CHANGE_SEQ.next_value(),
        onupdate=CHANGE_SEQ.next_value(),
        nullable=False,
        index=True,
    )


class Timestamps:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


# --------------------------------------------------------------------------- cihaz ve ders


class Device(Timestamps, Base):
    __tablename__ = "devices"

    id: Mapped[uuid.UUID] = _pk()
    name: Mapped[str] = mapped_column(String(80))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Course(Timestamps, Base):
    __tablename__ = "courses"

    id: Mapped[uuid.UUID] = _pk()
    device_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(120))
    glyph: Mapped[str | None] = mapped_column(String(16))
    default_lang: Mapped[str] = mapped_column(String(8), default="tr")
    glossary: Mapped[list[str]] = mapped_column(JSONB, default=list)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    change_seq: Mapped[int] = _change_seq()


# --------------------------------------------------------------------------- oturum ve girdiler


class StudySession(Timestamps, Base):
    """Bir ders veya toplantı kaydı. (Python'daki `Session` ile karışmasın diye bu ad.)"""

    __tablename__ = "sessions"

    id: Mapped[uuid.UUID] = _pk()
    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"))
    mode: Mapped[str] = mapped_column(String(16), default="lecture")
    title: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(16), default="recording", index=True)
    live: Mapped[bool] = mapped_column(Boolean, default=False)
    source_lang: Mapped[str] = mapped_column(String(8), default="auto")
    card_lang_mode: Mapped[str] = mapped_column(String(16), default="same")
    # Kart ve test üretilsin mi? Toplantıda varsayılan kapalı (README §5.8).
    study_outputs: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    recorded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_ms: Mapped[int | None] = mapped_column(BigInteger)
    expected_segments: Mapped[int | None] = mapped_column(Integer)
    finalized_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    import_path: Mapped[str | None] = mapped_column(Text)
    import_sha256: Mapped[str | None] = mapped_column(String(64))
    error: Mapped[str | None] = mapped_column(Text)
    stats: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    change_seq: Mapped[int] = _change_seq()

    segments: Mapped[list[AudioSegment]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="AudioSegment.seq",
    )


class AudioSegment(Timestamps, Base):
    __tablename__ = "audio_segments"
    __table_args__ = (UniqueConstraint("session_id", "seq"),)

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    seq: Mapped[int] = mapped_column(Integer)
    path: Mapped[str] = mapped_column(Text)
    offset_ms: Mapped[int] = mapped_column(BigInteger)
    duration_ms: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    bytes: Mapped[int] = mapped_column(BigInteger)
    normalized_path: Mapped[str | None] = mapped_column(Text)
    transcribed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    session: Mapped[StudySession] = relationship(back_populates="segments")


class BoardImage(Timestamps, Base):
    __tablename__ = "board_images"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    path: Mapped[str] = mapped_column(Text)
    at_ms: Mapped[int | None] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Bookmark(Timestamps, Base):
    __tablename__ = "bookmarks"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    at_ms: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str | None] = mapped_column(Text)


class Note(Timestamps, Base):
    """Kullanıcının yazdığı hızlı not (M13). `at_ms` boşsa kayıttan bağımsızdır."""

    __tablename__ = "notes"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    at_ms: Mapped[int | None] = mapped_column(BigInteger)
    text: Mapped[str] = mapped_column(Text)
    change_seq: Mapped[int] = _change_seq()


# --------------------------------------------------------------------------- hat çıktıları


class TranscriptSeg(Base):
    __tablename__ = "transcript_segs"
    __table_args__ = (UniqueConstraint("session_id", "idx"),)

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    audio_segment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("audio_segments.id", ondelete="CASCADE"), index=True
    )
    idx: Mapped[int] = mapped_column(Integer)
    start_ms: Mapped[int] = mapped_column(BigInteger)
    end_ms: Mapped[int] = mapped_column(BigInteger)
    text: Mapped[str] = mapped_column(Text)
    avg_logprob: Mapped[float | None] = mapped_column(Float)


class BoardNote(Base):
    __tablename__ = "board_notes"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    board_image_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("board_images.id", ondelete="CASCADE"), unique=True
    )
    content_md: Mapped[str] = mapped_column(Text)
    latex: Mapped[list[str]] = mapped_column(JSONB, default=list)
    uncertain: Mapped[bool] = mapped_column(Boolean, default=False)


class Summary(Timestamps, Base):
    __tablename__ = "summaries"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    title: Mapped[str] = mapped_column(String(200))
    tldr: Mapped[str] = mapped_column(Text)
    chapters: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    key_points: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    formulas: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    meeting: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    prompt_version: Mapped[str] = mapped_column(String(32))
    change_seq: Mapped[int] = _change_seq()


class Concept(Timestamps, Base):
    __tablename__ = "concepts"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    term: Mapped[str] = mapped_column(String(200))
    definition: Mapped[str] = mapped_column(Text)
    example: Mapped[str | None] = mapped_column(Text)
    importance: Mapped[int] = mapped_column(SmallInteger, default=2)
    source_ids: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    change_seq: Mapped[int] = _change_seq()


class Card(Timestamps, Base):
    __tablename__ = "cards"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    concept_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("concepts.id", ondelete="SET NULL"))
    type: Mapped[str] = mapped_column(String(16))
    front: Mapped[str] = mapped_column(Text)
    back: Mapped[str] = mapped_column(Text)
    extra: Mapped[str | None] = mapped_column(Text)
    bloom: Mapped[str] = mapped_column(String(16))
    source_ids: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    covers_bookmark: Mapped[str | None] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="active")
    origin: Mapped[str] = mapped_column(String(16), default="ai")
    version: Mapped[int] = mapped_column(Integer, default=1)
    prompt_version: Mapped[str | None] = mapped_column(String(32))
    change_seq: Mapped[int] = _change_seq()


class QuizItem(Timestamps, Base):
    __tablename__ = "quiz_items"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    type: Mapped[str] = mapped_column(String(16))
    prompt: Mapped[str] = mapped_column(Text)
    options: Mapped[list[str] | None] = mapped_column(JSONB)
    correct_index: Mapped[int | None] = mapped_column(SmallInteger)
    answer_text: Mapped[str | None] = mapped_column(Text)
    explanation: Mapped[str] = mapped_column(Text)
    source_ids: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    status: Mapped[str] = mapped_column(String(16), default="active")
    prompt_version: Mapped[str | None] = mapped_column(String(32))
    change_seq: Mapped[int] = _change_seq()


class Tombstone(Base):
    """Sunucuda kalıcı olarak silinen kayıtlar; senkron bunları telefona `deleted` olarak bildirir."""

    __tablename__ = "tombstones"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    entity: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    change_seq: Mapped[int] = _change_seq()


# --------------------------------------------------------------------------- kuyruk ve maliyet


class Job(Timestamps, Base):
    __tablename__ = "jobs"
    __table_args__ = (
        # Aynı iş (ör. aynı segmentin yazıya dökülmesi) aynı anda iki kez kuyrukta olamaz.
        Index(
            "uq_jobs_active",
            "session_id",
            "kind",
            "dedupe_key",
            unique=True,
            postgresql_where=text("status IN ('queued', 'running')"),
        ),
        Index("ix_jobs_pick", "status", "run_after"),
    )

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(32))
    dedupe_key: Mapped[str] = mapped_column(String(64), default="")
    status: Mapped[str] = mapped_column(String(16), default="queued")
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    run_after: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    locked_by: Mapped[str | None] = mapped_column(String(64))
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    error: Mapped[str | None] = mapped_column(Text)


class UsageEvent(Base):
    __tablename__ = "usage_events"

    id: Mapped[uuid.UUID] = _pk()
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sessions.id", ondelete="SET NULL"), index=True
    )
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("jobs.id", ondelete="SET NULL"))
    provider: Mapped[str] = mapped_column(String(32))
    model: Mapped[str] = mapped_column(String(64))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cache_read_tokens: Mapped[int] = mapped_column(Integer, default=0)
    audio_seconds: Mapped[float] = mapped_column(Float, default=0)
    cost_usd_estimate: Mapped[float] = mapped_column(Numeric(10, 5), default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReviewBackup(Base):
    """Telefondaki tekrar geçmişinin yedeği (S12): gzip'li JSON, sunucu içeriğini yorumlamaz."""

    __tablename__ = "review_backups"

    device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("devices.id", ondelete="CASCADE"), primary_key=True
    )
    payload: Mapped[bytes] = mapped_column(LargeBinary)
    schema_version: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


SYNCED_MODELS: dict[str, type[Base]] = {
    "courses": Course,
    "sessions": StudySession,
    "notes": Note,
    "summaries": Summary,
    "concepts": Concept,
    "cards": Card,
    "quiz_items": QuizItem,
}
