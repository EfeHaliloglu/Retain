"""Derse sor bağlamı (S11, README §5.13).

- Oturum kapsamı: oturumun §5.2 bloğunun tamamı. Kimlikler blokta olduğu gibi (`s014`, `b01`, `n02`).
- Ders kapsamı: her oturumun özeti ve kavramları, ardından soruya en çok benzeyen döküm pencereleri
  ile tahta ve not satırları (rapidfuzz; vektör veritabanı yok). Oturumlar arasında kimlik
  çakışmasın diye kimlik oturum sırasıyla öneklenir: `2:s014`.

Atıflar cevaptan `[s014]` / `[2:s014]` biçiminde çıkarılır; bağlamda olmayan atıf metinden silinir.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field

from rapidfuzz import fuzz

from app.ai.transcript_format import SourceRef, TranscriptBlock

WINDOW = 3  # bir döküm penceresi kaç satır
TOP_WINDOWS = 12
LINE_ID = re.compile(r"^\[(?P<id>[sbn]\d+)(?P<rest>[^\]]*)\]\s?(?P<text>.*)$")
CITATION = re.compile(r"\s?\[(?P<id>(?:\d+:)?[sbn]\d+)\]")


@dataclass(frozen=True)
class Cited:
    source_id: str
    session_id: uuid.UUID
    start_ms: int | None


@dataclass
class AskContext:
    text: str
    sources: dict[str, Cited] = field(default_factory=dict)


@dataclass(frozen=True)
class SessionDigest:
    """Ders kapsamında bir oturumun bağlama giren kısmı."""

    session_id: uuid.UUID
    label: str  # "2026-12-01, Ders 3"
    tldr: str | None
    concepts: list[tuple[str, str]]  # (terim, tanım)
    block: TranscriptBlock


def session_context(session_id: uuid.UUID, block: TranscriptBlock) -> AskContext:
    return AskContext(
        text=block.text,
        sources={k: Cited(k, session_id, ref.start_ms) for k, ref in block.sources.items()},
    )


def _lines(block: TranscriptBlock) -> list[tuple[str, str, str]]:
    """(kimlik, satırın etiket kısmı, metin): yalnızca kaynak satırları."""
    out = []
    for line in block.text.splitlines():
        m = LINE_ID.match(line)
        if m:
            out.append((m.group("id"), m.group("rest"), m.group("text")))
    return out


def course_context(course_title: str, question: str, digests: list[SessionDigest]) -> AskContext:
    sources: dict[str, Cited] = {}
    head = [f"<ders>{course_title}</ders>", "<oturumlar>"]
    candidates: list[tuple[float, int, list[str]]] = []  # (puan, sıra, satırlar)
    order = 0
    for n, d in enumerate(digests, start=1):
        head.append(f'<oturum no="{n}">{d.label}')
        if d.tldr:
            head.append(f"Özet: {d.tldr}")
        for term, definition in d.concepts[:12]:
            head.append(f"- {term}: {definition}")
        head.append("</oturum>")
        lines = _lines(d.block)
        refs: dict[str, SourceRef] = d.block.sources

        def tag(
            sid: str,
            rest: str,
            text: str,
            n: int = n,
            refs: dict[str, SourceRef] = refs,
            owner: uuid.UUID = d.session_id,
        ) -> str:
            key = f"{n}:{sid}"
            sources[key] = Cited(key, owner, refs[sid].start_ms if sid in refs else None)
            return f"[{key}{rest}] {text}"

        transcript = [ln for ln in lines if ln[0].startswith("s")]
        for i in range(0, len(transcript), WINDOW - 1 or 1):  # pencereler bir satır örtüşür
            win = transcript[i : i + WINDOW]
            if not win:
                break
            joined = " ".join(t for _, _, t in win)
            score = fuzz.token_set_ratio(question, joined)
            candidates.append((score, order, [tag(*ln) for ln in win]))
            order += 1
        for ln in lines:
            if not ln[0].startswith("s"):
                candidates.append((fuzz.token_set_ratio(question, ln[2]), order, [tag(*ln)]))
                order += 1
    head.append("</oturumlar>")
    best = sorted(candidates, key=lambda c: (-c[0], c[1]))[:TOP_WINDOWS]
    body = ["<parcalar>"]
    seen: set[str] = set()
    for _, _, lines_ in sorted(best, key=lambda c: c[1]):
        for line in lines_:
            if line not in seen:
                seen.add(line)
                body.append(line)
    body.append("</parcalar>")
    # Yalnızca bağlama giren satırlar atıf olarak geçerlidir.
    used = {m.group(1) for line in body for m in [re.match(r"^\[((?:\d+:)?[sbn]\d+)", line)] if m}
    return AskContext(text="\n".join(head + body), sources={k: v for k, v in sources.items() if k in used})


def check_citations(answer_md: str, ctx: AskContext) -> tuple[str, list[Cited]]:
    """Bağlamda olmayan atıfları metinden siler; geçerlileri ilk geçiş sırasıyla döner."""
    found: list[Cited] = []
    seen: set[str] = set()

    def keep(m: re.Match[str]) -> str:
        sid = m.group("id")
        cited = ctx.sources.get(sid)
        if cited is None:
            return ""
        if sid not in seen:
            seen.add(sid)
            found.append(cited)
        return m.group(0)

    cleaned = CITATION.sub(keep, answer_md)
    return cleaned.strip(), found
