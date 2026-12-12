"""Veritabanı gerektirmeyen saf birimler: kimlikler, şema dönüştürücü, transkript biçimi."""

from __future__ import annotations

import random
import uuid
from datetime import datetime

import pytest

from app.ai.schemas import CardsOutput, ConsolidateOutput, QuizOutput, strict_schema
from app.ai.transcript_format import BoardIn, NoteIn, SegIn, build, clock, seg_id_width
from app.ids import uuid7
from app.worker.stages.common import card_target
from app.worker.stages.generate import shuffle_options


def test_uuid7_version_variant_and_order() -> None:
    a, b = uuid7(ms=1_000), uuid7(ms=2_000)
    assert a.version == 7
    assert a.variant == uuid.RFC_4122
    assert a < b
    assert uuid7().int >> 80 > 0


def _walk(node, fn):  # type: ignore[no-untyped-def]
    fn(node)
    if isinstance(node, dict):
        for v in node.values():
            _walk(v, fn)
    elif isinstance(node, list):
        for v in node:
            _walk(v, fn)


@pytest.mark.parametrize("model", [CardsOutput, QuizOutput, ConsolidateOutput])
def test_strict_schema_is_closed_and_ref_free(model) -> None:  # type: ignore[no-untyped-def]
    schema = strict_schema(model)

    def check(n):  # type: ignore[no-untyped-def]
        if isinstance(n, dict):
            assert "$ref" not in n and "$defs" not in n
            assert not isinstance(n.get("title"), str)  # meta başlık atılır; `title` alanı kalır
            if n.get("type") == "object":
                assert n["additionalProperties"] is False
                assert set(n["required"]) == set(n["properties"])

    _walk(schema, check)


def test_strict_schema_matches_readme_cards_example() -> None:
    card = strict_schema(CardsOutput)["properties"]["cards"]["items"]["properties"]
    assert card["concept_term"] == {"type": ["string", "null"]}
    assert card["type"] == {"type": "string", "enum": ["basic", "cloze", "reverse"]}
    assert card["source_ids"] == {"type": "array", "items": {"type": "string"}}


def test_strict_schema_keeps_fields_named_like_keywords() -> None:
    props = strict_schema(ConsolidateOutput)["properties"]
    assert props["title"] == {"type": "string"} and "title" in strict_schema(ConsolidateOutput)["required"]
    chapter = props["chapters"]["items"]
    assert "title" in chapter["properties"] and "title" in chapter["required"]


def test_strict_schema_nullable_object() -> None:
    meeting = strict_schema(ConsolidateOutput)["properties"]["meeting"]
    assert "anyOf" in meeting  # nesne | null: anyOf olarak kalır
    assert {"type": "null"} in meeting["anyOf"]


def test_clock_and_width() -> None:
    assert clock(0) == "00:00:00"
    assert clock(3_725_000) == "01:02:05"
    assert seg_id_width(1000) == 3
    assert seg_id_width(1001) == 4


def test_transcript_block_format() -> None:
    block = build(
        course_title="Veri Yapıları",
        mode="lecture",
        recorded_at=datetime(2026, 12, 12, 9, 40),
        duration_ms=87 * 60_000,
        segments=[
            SegIn(12_000, "ikinci", -0.2),
            SegIn(0, "Evet arkadaşlar,\n bugün yığın", -0.1),
            SegIn(20_000, "anlaşılmaz", -1.5),
        ],
        boards=[BoardIn("Yığın: LIFO", 1_270_000), BoardIn("Bağlı liste", 2_935_000)],
        notes=[NoteIn("geçen haftaki örnek", None), NoteIn("vizede soracakmış", 2_210_000)],
        bookmarks_ms=[3_760_000, 2_225_000],
    )
    lines = block.text.splitlines()
    assert lines[0] == "<ders>Veri Yapıları — 2026-12-12, 09:40, 87 dk, mod: ders</ders>"
    assert lines[2] == "★ 00:37:05"
    assert "[b01 @00:21:10] Yığın: LIFO" in lines
    assert "[n01 @00:36:50] vizede soracakmış" in lines  # zamanlı not önce
    assert "[n02] geçen haftaki örnek" in lines
    assert "[s000 00:00:00] Evet arkadaşlar, bugün yığın" in lines  # satır tek satıra iner
    assert "[s002 00:00:20] anlaşılmaz [?]" in lines
    assert block.ids == {"s000", "s001", "s002", "b01", "b02", "n01", "n02"}
    assert block.sources["s001"].start_ms == 12_000


def test_transcript_block_four_digit_ids() -> None:
    block = build(
        course_title=None,
        mode="meeting",
        recorded_at=None,
        duration_ms=None,
        segments=[SegIn(i * 1000, f"t{i}") for i in range(1001)],
    )
    assert "[s0000 00:00:00] t0" in block.text
    assert "[s1000 00:16:40] t1000" in block.text
    assert block.text.startswith("<ders>Ders, mod: toplantı</ders>")


def test_card_target() -> None:
    assert card_target(10 * 60_000, 0, True) == 8
    assert card_target(54 * 60_000, 0, True) == 27
    assert card_target(240 * 60_000, 0, True) == 40
    assert card_target(None, 600, False) == 10
    assert card_target(None, 10, False) == 3


def test_shuffle_options_balances_positions() -> None:
    rng = random.Random(1)
    positions = [0, 0, 0, 0]
    for _ in range(400):
        opts, idx = shuffle_options(rng, ["doğru", "a", "b", "c"], 0)
        assert opts[idx] == "doğru"
        positions[idx] += 1
    assert min(positions) > 60  # her konum ~100


def test_verify_source_text_includes_context() -> None:
    from app.worker.stages.verify import _source_text

    block = "\n".join(
        ["<tahta>", "[b01] F = m a", "</tahta>", "<dokum>"]
        + [f"[s{i:03d} 00:00:{i:02d}] cümle {i}" for i in range(10)]
        + ["</dokum>"]
    )
    out = _source_text(block, ["s005", "b01"]).splitlines()
    assert out[0] == ">> [b01] F = m a"
    assert [line[:3] for line in out[1:]] == ["   ", "   ", ">> ", "   ", "   "]
    assert out[3].endswith("cümle 5") and out[1].endswith("cümle 3") and out[5].endswith("cümle 7")
