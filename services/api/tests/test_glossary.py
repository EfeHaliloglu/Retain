"""Ders sözlüğü (S9) ve kart dili ayarı (S8).

Sözlük: kullanıcının derse yazdığı terimler + dersin diğer oturumlarının kavramları. Özet, kart ve
test prompt'larına bağlam; Gemini Transcribe'a `custom_vocabulary` olarak gider. Groq/Whisper
isteğine hiçbir biçimde girmez (ADR-002).
"""

from __future__ import annotations

import uuid
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai.providers import FallbackSTT
from app.ai.providers.base import SttResult, SttSegment, Usage
from app.ai.providers.fake import FakeLLM
from app.ai.providers.gemini import GeminiSTT
from app.ai.providers.stt_groq import GroqSTT
from app.ids import uuid7
from app.models import StudySession
from app.worker.stages.common import GLOSSARY_MAX, StageContext, course_glossary
from tests.conftest import new_session, upload_segment

TERMS = ("Amortized analysis", "Big-O notasyonu")


class RecordingSTT:
    """Sahte Gemini: aldığı sözlüğü kaydeder."""

    name = "gemini"

    def __init__(self) -> None:
        self.vocabularies: list[list[str]] = []

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult:
        self.vocabularies.append(list(vocabulary))
        return SttResult(
            segments=[SttSegment(0, 5000, "Kilogram kütle birimidir; amortized analysis ortalamadır.")],
            usage=Usage("gemini", "fake", audio_seconds=5),
            language=lang,
        )


def _course(client: TestClient, auth: dict[str, str], glossary: list[str]) -> str:
    cid = str(uuid7())
    body = {"id": cid, "title": "Algoritmalar", "glossary": glossary}
    r = client.post("/v1/courses", headers=auth, json=body)
    assert r.status_code in (200, 201), r.text
    return cid


def _recorded(client: TestClient, auth: dict[str, str], cid: str | None, **body: Any) -> str:
    sid = new_session(client, auth, course_id=cid, source_lang="tr", **body)
    assert upload_segment(client, auth, sid, 0).status_code == 201
    r = client.post(
        f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1, "duration_ms": 30_000}
    )
    assert r.status_code == 200, r.text
    return sid


def _tasks(llm: FakeLLM, schema: str) -> list[str]:
    """Bir şemanın görev blokları (son blok; ilki önbellekli transkript bloğudur)."""
    return [blocks[-1] for name, _, blocks in llm.prompts if name == schema]


def _systems(llm: FakeLLM, schema: str) -> set[str]:
    return {system for name, system, _ in llm.prompts if name == schema}


# --- Sözlüğün kurulması --------------------------------------------------------------------------


def test_course_glossary_merges_own_terms_and_earlier_concepts(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any
) -> None:
    cid = _course(client, auth, ["kütle", " kilogram ", ""])
    first = _recorded(client, auth, cid)
    run_jobs()
    second = new_session(client, auth, course_id=cid)

    s2 = db.get(StudySession, uuid.UUID(second))
    assert s2 is not None
    # Kullanıcının terimleri önce; önceki oturumun kavramları önem sırasıyla; "Kilogram" tekrar etmez.
    assert course_glossary(db, s2) == ["kütle", "kilogram", "Temel büyüklük"]
    # Oturumun kendi kavramları kendi sözlüğüne girmez.
    s1 = db.get(StudySession, uuid.UUID(first))
    assert s1 is not None
    assert course_glossary(db, s1) == ["kütle", "kilogram"]
    # Derssiz oturumda sözlük yok.
    loose = db.get(StudySession, uuid.UUID(new_session(client, auth)))
    assert loose is not None and course_glossary(db, loose) == []


def test_course_glossary_is_capped(client: TestClient, auth: dict[str, str], db: Session) -> None:
    cid = _course(client, auth, [f"terim {i}" for i in range(1000)])
    sid = new_session(client, auth, course_id=cid)
    s = db.get(StudySession, uuid.UUID(sid))
    assert s is not None
    assert len(course_glossary(db, s)) == GLOSSARY_MAX


# --- Prompt'lara ve yazıya dökmeye giden sözlük -------------------------------------------------


def test_glossary_reaches_gemini_and_prompts(
    client: TestClient, auth: dict[str, str], ctx: StageContext, llm: FakeLLM, run_jobs: Any
) -> None:
    cid = _course(client, auth, list(TERMS))
    _recorded(client, auth, cid)
    run_jobs()
    llm.prompts.clear()

    stt = RecordingSTT()
    ctx.stt = stt
    _recorded(client, auth, cid)
    run_jobs()

    assert stt.vocabularies == [[*TERMS, "Temel büyüklük", "Kilogram"]]
    for schema in ("ConsolidateOutput", "CardsOutput", "QuizOutput"):
        tasks = _tasks(llm, schema)
        assert tasks, schema
        for task in tasks:
            assert "Ders sözlüğü" in task and "Amortized analysis; Big-O notasyonu" in task, (schema, task)
    # Sözlük görev bloğunda; önbellekli transkript bloğu oturumdan oturuma değişmez.
    assert all("Ders sözlüğü" not in blocks[0] for _, _, blocks in llm.prompts)
    assert any("Ders sözlüğü" in s for s in _systems(llm, "CardsOutput"))  # cards.v2 kuralı


def test_session_without_course_has_no_glossary_line(
    client: TestClient, auth: dict[str, str], llm: FakeLLM, run_jobs: Any
) -> None:
    _recorded(client, auth, None)
    run_jobs()
    assert all("Ders sözlüğü (" not in blocks[-1] for _, _, blocks in llm.prompts)


def _groq_transport(seen: list[str]) -> httpx.MockTransport:
    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req.content.decode("utf-8", "replace"))
        return httpx.Response(
            200,
            json={
                "language": "turkish",
                "duration": 5.0,
                "segments": [{"start": 0.0, "end": 5.0, "text": "Kilogram kütle birimidir."}],
            },
        )

    return httpx.MockTransport(handler)


def test_groq_request_never_carries_glossary(
    client: TestClient, auth: dict[str, str], ctx: StageContext, run_jobs: Any
) -> None:
    """Hat üzerinden: sözlüğü olan derste Groq isteğinde ne `prompt` alanı ne de terimler var."""
    seen: list[str] = []
    groq = GroqSTT("test-key", "whisper-large-v3")
    groq._client = httpx.Client(base_url="https://groq.test", transport=_groq_transport(seen))
    backup = RecordingSTT()
    ctx.stt = FallbackSTT(groq, backup)  # asıl kurulum: Groq önce, Gemini yedek

    cid = _course(client, auth, list(TERMS))
    _recorded(client, auth, cid)
    run_jobs()

    assert len(seen) == 1
    body = seen[0]
    assert 'name="model"' in body and 'name="language"' in body
    assert 'name="prompt"' not in body
    for term in TERMS:
        assert term not in body
    assert backup.vocabularies == []  # Groq başardı; yedeğe gidilmedi


def test_groq_ignores_vocabulary_directly(tmp_path: Path) -> None:
    audio = tmp_path / "a.flac"
    audio.write_bytes(b"fLaC....")
    seen: list[str] = []
    groq = GroqSTT("test-key", "whisper-large-v3")
    groq._client = httpx.Client(base_url="https://groq.test", transport=_groq_transport(seen))
    groq.transcribe(audio, lang=None, vocabulary=[*TERMS, "Newton"])
    assert 'name="prompt"' not in seen[0]
    assert all(t not in seen[0] for t in [*TERMS, "Newton"])


class _FakeGenai:
    """Gemini SDK istemcisinin `files` ve `interactions` yüzeyi; istekleri kaydeder."""

    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.files = SimpleNamespace(
            upload=lambda file: SimpleNamespace(uri="files/x", mime_type="audio/flac", name="files/x"),
            delete=lambda name: None,
        )
        self.interactions = SimpleNamespace(create=self._create)

    def _create(self, **kw: Any) -> Any:
        self.requests.append(kw)
        word = SimpleNamespace(type="word_info", start_offset="0s", end_offset="0.5s", text="Kilogram.")
        return SimpleNamespace(
            steps=[SimpleNamespace(content=[SimpleNamespace(annotations=[word])])],
            output_text="Kilogram.",
            usage=None,
        )


def test_gemini_request_carries_custom_vocabulary(tmp_path: Path) -> None:
    audio = tmp_path / "a.flac"
    audio.write_bytes(b"fLaC....")
    stt = GeminiSTT.__new__(GeminiSTT)
    fake = _FakeGenai()
    stt._client = fake
    vocabulary = [*TERMS, *(f"t{i}" for i in range(1200))]

    r = stt.transcribe(audio, lang="tr", vocabulary=vocabulary)

    config = fake.requests[0]["generation_config"]["transcription_config"]
    assert config["custom_vocabulary"][:2] == list(TERMS)
    assert len(config["custom_vocabulary"]) == 1000  # Gemini sınırı
    assert config["language_codes"] == ["tr-TR"]
    assert [s.text for s in r.segments] == ["Kilogram."]

    stt.transcribe(audio, lang=None, vocabulary=[])
    assert "custom_vocabulary" not in fake.requests[1]["generation_config"]["transcription_config"]


def test_fallback_to_gemini_gets_glossary(
    client: TestClient, auth: dict[str, str], ctx: StageContext, run_jobs: Any
) -> None:
    """Groq geçici hata verince Gemini yedeği sözlüğü alır; Groq isteğinde yine yok."""
    seen: list[str] = []

    def busy(req: httpx.Request) -> httpx.Response:
        seen.append(req.content.decode("utf-8", "replace"))
        return httpx.Response(503, text="busy")

    groq = GroqSTT("test-key", "whisper-large-v3")
    groq._client = httpx.Client(base_url="https://groq.test", transport=httpx.MockTransport(busy))
    backup = RecordingSTT()
    ctx.stt = FallbackSTT(groq, backup)

    cid = _course(client, auth, list(TERMS))
    _recorded(client, auth, cid)
    run_jobs()

    assert seen and all(t not in body for body in seen for t in TERMS)
    assert backup.vocabularies[0] == list(TERMS)


# --- Kart dili ayarı (S8) ----------------------------------------------------------------------


def test_card_lang_mode_reaches_cards_and_quiz(
    client: TestClient, auth: dict[str, str], llm: FakeLLM, run_jobs: Any
) -> None:
    sid = _recorded(client, auth, None, card_lang_mode="bilingual")
    run_jobs()
    pkg = client.get(f"/v1/sessions/{sid}", headers=auth).json()
    assert pkg["session"]["card_lang_mode"] == "bilingual"
    assert pkg["session"]["status"] == "ready", pkg["session"]["error"]
    for schema in ("CardsOutput", "QuizOutput"):
        tasks = _tasks(llm, schema)
        assert tasks and all("Dil ayarı: çift dilli" in t for t in tasks), schema
    assert any("Çift dilli" in s for s in _systems(llm, "CardsOutput"))


def test_card_lang_mode_default_and_tr(
    client: TestClient, auth: dict[str, str], llm: FakeLLM, run_jobs: Any
) -> None:
    _recorded(client, auth, None)
    run_jobs()
    assert all("Dil ayarı: kaynağın dilinde" in t for t in _tasks(llm, "CardsOutput"))
    llm.prompts.clear()
    _recorded(client, auth, None, card_lang_mode="tr")
    run_jobs()
    assert all("Dil ayarı: Türkçe" in t for t in _tasks(llm, "QuizOutput"))


def test_card_lang_mode_is_validated_and_locked(client: TestClient, auth: dict[str, str]) -> None:
    sid = str(uuid7())
    bad = client.put(f"/v1/sessions/{sid}", headers=auth, json={"card_lang_mode": "source"})
    assert bad.status_code == 422
    sid = _recorded(client, auth, None, card_lang_mode="tr")
    r = client.put(f"/v1/sessions/{sid}", headers=auth, json={"card_lang_mode": "bilingual"})
    assert r.status_code == 409, r.text
