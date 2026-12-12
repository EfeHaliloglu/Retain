"""Transkripti modele verme biçimi (README §5.2).

Model transkripti, tahta notlarını, kullanıcı notlarını ve işaretleri kısa kimliklerle görür
(`s012`, `b03`, `n02`) ve çıktıda bu kimliklere atıf yapar. Bu modül saf: veritabanı bilmez,
girdi olarak basit kayıtlar alır, metni ve kimlik → kaynak eşlemesini döndürür.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

LOW_CONFIDENCE_LOGPROB = -1.0
MODE_LABEL = {"lecture": "ders", "meeting": "toplantı"}


@dataclass(frozen=True)
class SegIn:
    start_ms: int
    text: str
    avg_logprob: float | None = None
    ref: str | None = None  # veritabanı kimliği (atıfları geri çözmek için)


@dataclass(frozen=True)
class BoardIn:
    content_md: str
    at_ms: int | None = None
    ref: str | None = None


@dataclass(frozen=True)
class NoteIn:
    text: str
    at_ms: int | None = None
    ref: str | None = None


@dataclass(frozen=True)
class SourceRef:
    kind: Literal["transcript", "board", "note"]
    ref: str | None
    start_ms: int | None


@dataclass
class TranscriptBlock:
    text: str
    sources: dict[str, SourceRef] = field(default_factory=dict)

    @property
    def ids(self) -> set[str]:
        return set(self.sources)


def clock(ms: int) -> str:
    s = max(0, ms) // 1000
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def seg_id_width(count: int) -> int:
    return 3 if count <= 1000 else 4


def _one_line(text: str) -> str:
    return " ".join(text.split())


def build(
    *,
    course_title: str | None,
    mode: str,
    recorded_at: datetime | None,
    duration_ms: int | None,
    segments: Sequence[SegIn],
    boards: Sequence[BoardIn] = (),
    notes: Sequence[NoteIn] = (),
    bookmarks_ms: Sequence[int] = (),
) -> TranscriptBlock:
    sources: dict[str, SourceRef] = {}
    head = [course_title or "Ders"]
    if recorded_at is not None:
        head.append(recorded_at.strftime("%Y-%m-%d, %H:%M"))
    if duration_ms:
        head.append(f"{round(duration_ms / 60000)} dk")
    head_text = " — ".join(head[:2]) + "".join(f", {h}" for h in head[2:])
    lines = [f"<ders>{head_text}, mod: {MODE_LABEL.get(mode, mode)}</ders>"]

    lines.append("<isaretler>")
    lines.extend(f"★ {clock(ms)}" for ms in sorted(bookmarks_ms))
    lines.append("</isaretler>")

    lines.append("<tahta>")
    for i, b in enumerate(sorted(boards, key=lambda b: (b.at_ms is None, b.at_ms or 0)), start=1):
        bid = f"b{i:02d}"
        sources[bid] = SourceRef("board", b.ref, b.at_ms)
        at = f" @{clock(b.at_ms)}" if b.at_ms is not None else ""
        lines.append(f"[{bid}{at}] {_one_line(b.content_md)}")
    lines.append("</tahta>")

    lines.append("<notlar>")
    for i, n in enumerate(sorted(notes, key=lambda n: (n.at_ms is None, n.at_ms or 0)), start=1):
        nid = f"n{i:02d}"
        sources[nid] = SourceRef("note", n.ref, n.at_ms)
        at = f" @{clock(n.at_ms)}" if n.at_ms is not None else ""
        lines.append(f"[{nid}{at}] {_one_line(n.text)}")
    lines.append("</notlar>")

    lines.append("<dokum>")
    width = seg_id_width(len(segments))
    for i, s in enumerate(sorted(segments, key=lambda s: s.start_ms)):
        sid = f"s{i:0{width}d}"
        sources[sid] = SourceRef("transcript", s.ref, s.start_ms)
        low = " [?]" if s.avg_logprob is not None and s.avg_logprob < LOW_CONFIDENCE_LOGPROB else ""
        lines.append(f"[{sid} {clock(s.start_ms)}] {_one_line(s.text)}{low}")
    lines.append("</dokum>")

    return TranscriptBlock(text="\n".join(lines), sources=sources)
