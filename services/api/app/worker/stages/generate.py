"""Metin aşamaları: `board`, `consolidate`, `cards`, `quiz` (README §5.1–§5.5, §5.9).

Her aşama idempotenttir: çıktısını oturum için silip yeniden yazar. Kullanıcının elle
eklediği veya düzenlediği kartlara (`origin != 'ai'`) dokunulmaz.
"""

from __future__ import annotations

import itertools
import math
import random
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import storage
from app.ai.prompts import load_prompt
from app.ai.schemas import BoardOutput, CardsOutput, ConsolidateOutput, QuizOutput
from app.ids import uuid7
from app.models import BoardImage, BoardNote, Card, Concept, Job, Note, QuizItem, StudySession, Summary
from app.worker.stages.common import (
    StageContext,
    StageError,
    card_target,
    course_glossary,
    delete_synced,
    get_session,
    glossary_line,
    load_block,
    record_usage,
    user_instruction,
)

# README §5.12: 90 dakikayı aşan kayıtta kart ve test, bölüm gruplarına ayrılmış birkaç çağrıyla
# üretilir (aynı önbellekli transkript bloğu, farklı görev bloğu); çıktı token sınırına takılmaz.
LONG_SESSION_MS = 90 * 60_000
GROUP_SPAN_MS = 45 * 60_000


def chapter_scopes(db: Session, s: StudySession) -> list[tuple[str, float]]:
    """(görev bloğuna eklenecek kapsam satırı, payı) listesi. Kısa kayıtta tek, kapsamsız çağrı."""
    summary = db.get(Summary, s.id)
    chapters = (summary.chapters if summary else None) or []
    if (s.duration_ms or 0) <= LONG_SESSION_MS or len(chapters) < 2:
        return [("", 1.0)]
    n = min(len(chapters), max(2, math.ceil((s.duration_ms or 0) / GROUP_SPAN_MS)))
    bounds = [round(i * len(chapters) / n) for i in range(n + 1)]
    scopes = []
    for a, b in itertools.pairwise(bounds):
        group = chapters[a:b]
        titles = "; ".join(str(c.get("title", "")) for c in group)
        line = (
            f"Kapsam: yalnızca {group[0].get('start_id')}–{group[-1].get('end_id')} aralığındaki "
            f"bölümler ({titles}). Diğer bölümlerden kart veya soru üretme."
        )
        scopes.append((line, len(group) / len(chapters)))
    return scopes


# README §5.10 `card_lang_mode` (S8). Oturumda saklanır, kart ve test görev bloklarına girer.
LANG_RULE = {
    "same": "Dil ayarı: kaynağın dilinde yaz.",
    "tr": "Dil ayarı: Türkçe. Kaynak başka dildeyse de her şeyi Türkçe yaz.",
    "bilingual": (
        "Dil ayarı: çift dilli. Terim kaynaktaki dilde ve yazımıyla kalır; soru, cevap ve açıklama "
        'Türkçe (ör. ön yüz "Amortized analysis nedir?", arka yüz Türkçe).'
    ),
}


def lang_rule(mode: str) -> str:
    return LANG_RULE.get(mode, LANG_RULE["same"])


def board(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    img_id = job.payload.get("image_id")
    img = db.get(BoardImage, uuid.UUID(str(img_id))) if img_id else None
    if img is None or img.session_id != s.id:
        raise StageError(f"fotoğraf yok: {img_id}")
    version = "board.v1"
    res = ctx.llm.vision(
        images=[storage.abs_path(img.path)],
        prompt=load_prompt(version),
        schema=BoardOutput,
        model=ctx.settings.llm_model_vision,
    )
    db.execute(delete(BoardNote).where(BoardNote.board_image_id == img.id))
    db.add(
        BoardNote(
            id=uuid7(),
            session_id=s.id,
            board_image_id=img.id,
            content_md=res.output.content_md,
            latex=res.output.latex,
            uncertain=res.output.uncertain,
        )
    )
    img.processed_at = datetime.now(UTC)
    record_usage(db, s.id, job, res.usage)
    db.commit()


def consolidate(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    block = load_block(db, s)
    version = "consolidate.v2"
    glossary = glossary_line(course_glossary(db, s))
    res = ctx.llm.generate(
        system=load_prompt(version),
        blocks=[
            block.text,
            "\n".join(
                filter(
                    None,
                    [
                        "Bu kaynaktan özeti, bölümleri, ana noktaları, kavramları ve formülleri çıkar.",
                        glossary,
                        user_instruction(job),
                    ],
                )
            ),
        ],
        schema=ConsolidateOutput,
        model=ctx.settings.llm_model_smart,
    )
    out: ConsolidateOutput = res.output
    summary = db.get(Summary, s.id) or Summary(session_id=s.id)
    summary.title = out.title
    summary.tldr = out.tldr
    summary.chapters = [c.model_dump() for c in out.chapters]
    summary.key_points = [k.model_dump() for k in out.key_points]
    summary.formulas = [f.model_dump() for f in out.formulas]
    summary.meeting = out.meeting.model_dump() if out.meeting else None
    summary.prompt_version = version
    db.add(summary)

    # Kavramlar yeniden yazılırken kartların kavram bağı kopar (ilk işlemede kartlar zaten sonra
    # üretilir). Bağ ORM ile koparılır ki kartların `change_seq`'i artsın ve telefon da güncellensin.
    old_ids = list(db.scalars(select(Concept.id).where(Concept.session_id == s.id)))
    if old_ids:
        for card in db.scalars(select(Card).where(Card.concept_id.in_(old_ids))):
            card.concept_id = None
    delete_synced(db, Concept, "concepts", Concept.session_id == s.id)
    for c in out.concepts:
        db.add(
            Concept(
                id=uuid7(),
                session_id=s.id,
                term=c.term,
                definition=c.definition,
                example=c.example,
                importance=c.importance,
                source_ids=c.source_ids,
            )
        )
    if not s.title:
        s.title = out.title
    record_usage(db, s.id, job, res.usage)
    db.commit()


def _concept_lines(db: Session, session_id: uuid.UUID) -> tuple[str, dict[str, uuid.UUID]]:
    concepts = db.scalars(
        select(Concept).where(Concept.session_id == session_id).order_by(Concept.importance.desc())
    ).all()
    lines = [f"- {c.term} (önem {c.importance}): {c.definition}" for c in concepts]
    return "\n".join(lines) or "(kavram yok)", {c.term.casefold(): c.id for c in concepts}


def _note_words(db: Session, session_id: uuid.UUID) -> int:
    return sum(len(t.split()) for t in db.scalars(select(Note.text).where(Note.session_id == session_id)))


def cards(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    block = load_block(db, s)
    has_transcript = any(k.startswith("s") for k in block.sources)
    target = card_target(s.duration_ms, _note_words(db, s.id), has_transcript)
    concept_text, concept_ids = _concept_lines(db, s.id)
    glossary = glossary_line(course_glossary(db, s))
    version = "cards.v2"
    results = []
    for scope, share in chapter_scopes(db, s):
        n = target if share == 1.0 else max(3, round(target * share))
        lines = [
            f"Hedef kart sayısı: {n}.",
            scope,
            lang_rule(s.card_lang_mode),
            f"Kavramlar:\n{concept_text}",
            glossary,
            user_instruction(job),
        ]
        task = "<gorev>\n" + "\n".join(filter(None, lines)) + "\n</gorev>"
        results.append(
            ctx.llm.generate(
                system=load_prompt(version),
                blocks=[block.text, task],
                schema=CardsOutput,
                model=ctx.settings.llm_model_smart,
            )
        )
    # Kullanıcının düzenlediği AI kartları (version > 1) korunur; yeni üretimdeki tekrarları
    # `verify` ayıklar.
    delete_synced(db, Card, "cards", Card.session_id == s.id, Card.origin == "ai", Card.version == 1)
    for c in (c for res in results for c in res.output.cards):
        db.add(
            Card(
                id=uuid7(),
                session_id=s.id,
                concept_id=concept_ids.get((c.concept_term or "").casefold()),
                type=c.type,
                front=c.front,
                back=c.back,
                extra=c.extra,
                bloom=c.bloom,
                source_ids=c.source_ids,
                covers_bookmark=c.covers_bookmark,
                status="active",
                origin="ai",
                prompt_version=version,
            )
        )
    for res in results:
        record_usage(db, s.id, job, res.usage)
    db.commit()


def shuffle_options(rng: random.Random, options: list[str], correct_index: int) -> tuple[list[str], int]:
    """README §5.5: modeller doğru cevabı belli konumlara yığar; seçenekler üretimden sonra karışır."""
    correct = options[correct_index]
    shuffled = list(options)
    rng.shuffle(shuffled)
    return shuffled, shuffled.index(correct)


def quiz(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    block = load_block(db, s)
    count = 8 if (s.duration_ms or 0) < 30 * 60_000 else 12
    glossary = glossary_line(course_glossary(db, s))
    version = "quiz.v2"
    results = []
    for scope, share in chapter_scopes(db, s):
        n = count if share == 1.0 else max(2, round(count * share))
        results.append(
            ctx.llm.generate(
                system=load_prompt(version),
                blocks=[
                    block.text,
                    "<gorev>\n"
                    + "\n".join(
                        filter(
                            None,
                            [
                                f"Soru sayısı: {n}.",
                                scope,
                                lang_rule(s.card_lang_mode),
                                glossary,
                                user_instruction(job),
                            ],
                        )
                    )
                    + "\n</gorev>",
                ],
                schema=QuizOutput,
                model=ctx.settings.llm_model_smart,
            )
        )
    rng = random.Random(s.id.int)  # noqa: S311 - güvenlik değil, yalnızca konum karıştırma
    delete_synced(db, QuizItem, "quiz_items", QuizItem.session_id == s.id)
    for q in (q for res in results for q in res.output.items):
        options, correct = q.options, q.correct_index
        if q.type == "mcq" and options and correct is not None and 0 <= correct < len(options):
            options, correct = shuffle_options(rng, options, correct)
        db.add(
            QuizItem(
                id=uuid7(),
                session_id=s.id,
                type=q.type,
                prompt=q.prompt,
                options=options,
                correct_index=correct,
                answer_text=q.answer_text,
                explanation=q.explanation,
                source_ids=q.source_ids,
                status="active",
                prompt_version=version,
            )
        )
    for res in results:
        record_usage(db, s.id, job, res.usage)
    db.commit()
