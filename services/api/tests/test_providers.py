"""Gerçek sağlayıcı adaptörleri; ağ yok (sahte HTTP taşıyıcısı veya sahte SDK istemcisi)."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from app.ai.providers import FallbackSTT
from app.ai.providers.anthropic import AnthropicLLM
from app.ai.providers.base import RetryLater, SttResult, Usage
from app.ai.providers.gemini import InvalidModelOutput, words_to_segments
from app.ai.providers.http import ProviderRejected, check, translate
from app.ai.providers.stt_groq import GroqSTT, _lang_code
from app.ai.schemas import SourcedText

# --- http.check / translate -------------------------------------------------------------------


def test_check_classifies_status() -> None:
    check(200, {}, "")
    with pytest.raises(RetryLater) as e:
        check(429, {"retry-after": "12"}, "")
    assert e.value.retry_after == 12 and e.value.reason == "rate_limited"
    with pytest.raises(RetryLater) as e:
        check(529, {}, "")
    assert e.value.reason == "overloaded" and e.value.retry_after == 30
    with pytest.raises(ConnectionError):
        check(500, {}, "boom")
    with pytest.raises(ConnectionError):
        check(408, {}, "")
    with pytest.raises(ProviderRejected):
        check(400, {}, "bad")


def test_retry_wait_read_from_body() -> None:
    gemini = (
        '{"error":{"message":"Rate limit exceeded for model gemini-4-hydrogen (limit: 20 requests per '
        'day on Free Tier). Please retry in 23h16m38s or upgrade your tier","code":"too_many_requests"}}'
    )
    with pytest.raises(RetryLater) as e:
        check(429, {}, gemini)
    assert e.value.retry_after == 23 * 3600 + 16 * 60 + 38 and e.value.reason == "quota_exhausted"
    with pytest.raises(RetryLater) as e:
        check(429, {}, "Please retry in 12.5s.")
    assert e.value.retry_after == 12.5 and e.value.reason == "rate_limited"
    with pytest.raises(RetryLater) as e:
        check(429, {}, '{"details":[{"@type":"google.rpc.RetryInfo","retryDelay":"34s"}]}')
    assert e.value.retry_after == 34
    with pytest.raises(RetryLater) as e:  # başlık gövdeden önce gelir; tavan 24 saat
        check(429, {"retry-after": "5"}, "Please retry in 2h")
    assert e.value.retry_after == 5
    with pytest.raises(RetryLater) as e:
        check(429, {}, "retry in 99h")
    assert e.value.retry_after == 24 * 3600
    with pytest.raises(RetryLater) as e:  # milisaniye tanınmaz: varsayılan
        check(503, {}, "retry in 500ms")
    assert e.value.retry_after == 30


def test_billing_errors_wait_instead_of_failing() -> None:
    msg = "400 Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing"
    for status, text in ((400, msg), (402, ""), (429, "insufficient_quota")):
        with pytest.raises(RetryLater) as e:
            check(status, {}, text)
        assert e.value.reason == ("billing" if status != 429 else "rate_limited")
    with pytest.raises(RetryLater) as e:
        check(400, {}, msg)
    assert e.value.retry_after == 3600
    with pytest.raises(ProviderRejected):
        check(401, {}, "invalid x-api-key")


def test_translate_sdk_style_errors() -> None:
    class SdkError(Exception):
        def __init__(self, status: int, headers: dict[str, str]):
            super().__init__(f"err {status}")
            self.status_code = status
            self.response = SimpleNamespace(status_code=status, headers=headers)

    t = translate(SdkError(429, {"retry-after": "7"}))
    assert isinstance(t, RetryLater) and t.retry_after == 7
    assert isinstance(translate(SdkError(503, {})), RetryLater)
    assert isinstance(translate(SdkError(502, {})), ConnectionError)
    assert isinstance(translate(SdkError(401, {})), ProviderRejected)
    plain = ValueError("x")
    assert translate(plain) is plain


# --- Groq ------------------------------------------------------------------------------------


def _groq(handler: Any) -> GroqSTT:
    stt = GroqSTT("test-key", "whisper-large-v3")
    stt._client = httpx.Client(base_url="https://groq.test", transport=httpx.MockTransport(handler))
    return stt


def test_groq_transcribe(tmp_path: Path) -> None:
    audio = tmp_path / "a.flac"
    audio.write_bytes(b"fLaC....")
    seen: dict[str, Any] = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["path"] = req.url.path
        seen["body"] = req.content.decode("latin-1")
        return httpx.Response(
            200,
            json={
                "language": "turkish",
                "duration": 4.2,
                "segments": [
                    {"start": 0.0, "end": 2.5, "text": " Merhaba ", "avg_logprob": -0.2},
                    {"start": 2.5, "end": 3.0, "text": "  "},
                    {"start": 3.0, "end": 4.2, "text": "dünya.", "avg_logprob": -1.4},
                ],
            },
        )

    r = _groq(handler).transcribe(audio, lang="tr", vocabulary=["Newton"])
    assert seen["path"] == "/audio/transcriptions"
    assert 'name="language"' in seen["body"] and 'name="prompt"' not in seen["body"]
    assert [(s.start_ms, s.end_ms, s.text) for s in r.segments] == [
        (0, 2500, "Merhaba"),
        (3000, 4200, "dünya."),
    ]
    assert r.segments[1].avg_logprob == -1.4
    assert r.language == "tr"
    assert r.usage.audio_seconds == 10  # en az 10 s ücretlendirilir


def test_groq_rate_limit(tmp_path: Path) -> None:
    audio = tmp_path / "a.m4a"
    audio.write_bytes(b"x")
    stt = _groq(lambda req: httpx.Response(429, headers={"retry-after": "20"}, text="slow down"))
    with pytest.raises(RetryLater) as e:
        stt.transcribe(audio, lang=None, vocabulary=[])
    assert e.value.retry_after == 20


def test_lang_code() -> None:
    assert _lang_code("Turkish") == "tr"
    assert _lang_code("en") == "en"
    assert _lang_code("klingon") is None
    assert _lang_code(None) is None


# --- Fallback --------------------------------------------------------------------------------


class _Stt:
    def __init__(self, name: str, exc: BaseException | None = None):
        self.name, self.exc, self.calls = name, exc, []

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult:
        self.calls.append(vocabulary)
        if self.exc:
            raise self.exc
        return SttResult(segments=[], usage=Usage(self.name, "m"))


def test_fallback_on_transient_error(tmp_path: Path) -> None:
    primary, secondary = _Stt("groq", RetryLater(60)), _Stt("gemini")
    r = FallbackSTT(primary, secondary).transcribe(tmp_path, lang="tr", vocabulary=["Newton"])
    assert r.usage.provider == "gemini"
    assert primary.calls == [[]] and secondary.calls == [["Newton"]]  # sözlük yalnızca Gemini'ye


def test_fallback_not_used_for_rejected_request(tmp_path: Path) -> None:
    secondary = _Stt("gemini")
    with pytest.raises(ProviderRejected):
        FallbackSTT(_Stt("groq", ProviderRejected(400, "bad")), secondary).transcribe(
            tmp_path, lang=None, vocabulary=[]
        )
    assert secondary.calls == []


def test_fallback_both_fail_raises_primary_error(tmp_path: Path) -> None:
    first = RetryLater(45)
    with pytest.raises(RetryLater) as e:
        FallbackSTT(_Stt("groq", first), _Stt("gemini", ConnectionError("down"))).transcribe(
            tmp_path, lang=None, vocabulary=[]
        )
    assert e.value is first


# --- Gemini kelime → segment -----------------------------------------------------------------


def test_words_to_segments() -> None:
    words = [(0.0, 0.4, "Kuvvet"), (0.4, 0.8, "kütle"), (0.8, 1.2, "çarpı"), (1.2, 1.6, "ivmedir.")]
    words += [(2.0 + i, 2.5 + i, f"k{i}") for i in range(15)]  # noktasız uzun konuşma
    segs = words_to_segments(words)
    assert segs[0].text == "Kuvvet kütle çarpı ivmedir." and (segs[0].start_ms, segs[0].end_ms) == (0, 1600)
    assert all(s.end_ms - s.start_ms <= 14_000 for s in segs)
    assert sum(len(s.text.split()) for s in segs) == 19


# --- Anthropic (sahte SDK istemcisi) ---------------------------------------------------------


class _FakeMessages:
    def __init__(self, resp: Any):
        self.resp, self.calls = resp, []

    def create(self, **kw: Any) -> Any:
        self.calls.append(kw)
        return self.resp


def _resp(text: str, stop: str = "end_turn") -> Any:
    usage = SimpleNamespace(
        input_tokens=100, output_tokens=20, cache_creation_input_tokens=50, cache_read_input_tokens=900
    )
    return SimpleNamespace(
        stop_reason=stop,
        stop_details=SimpleNamespace(category="cyber") if stop == "refusal" else None,
        content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=text)],
        usage=usage,
        model="claude-sonnet-5-5",
    )


def _claude(resp: Any) -> tuple[AnthropicLLM, _FakeMessages, _FakeMessages]:
    llm = AnthropicLLM("test-key")
    plain, beta = _FakeMessages(resp), _FakeMessages(resp)
    llm._client = SimpleNamespace(messages=plain, beta=SimpleNamespace(messages=beta))  # type: ignore[assignment]
    return llm, plain, beta


def test_anthropic_generate_caches_transcript_and_uses_fallback() -> None:
    llm, plain, beta = _claude(_resp(json.dumps({"text": "F=ma", "source_ids": ["s0001"]})))
    r = llm.generate(
        system="sys", blocks=["TRANSKRİPT", "görev"], schema=SourcedText, model="claude-sonnet-5-5"
    )
    assert r.output.text == "F=ma"
    u = r.usage
    assert (u.input_tokens, u.output_tokens, u.cache_read_tokens, u.cache_write_tokens) == (100, 20, 900, 50)
    assert plain.calls == [] and len(beta.calls) == 1
    kw = beta.calls[0]
    assert kw["fallbacks"] == "default" and kw["betas"] == ["server-side-fallback-2026-07-01"]
    content = kw["messages"][0]["content"]
    assert content[0]["cache_control"] == {"type": "ephemeral"} and "cache_control" not in content[1]
    assert kw["output_config"]["format"]["type"] == "json_schema"


def test_anthropic_haiku_uses_plain_endpoint() -> None:
    llm, plain, beta = _claude(_resp(json.dumps({"text": "x", "source_ids": []})))
    llm.generate(system="s", blocks=["tek"], schema=SourcedText, model="claude-haiku-5-5")
    assert len(plain.calls) == 1 and beta.calls == []


def test_anthropic_refusal_and_bad_output() -> None:
    llm, _, _ = _claude(_resp("", stop="refusal"))
    with pytest.raises(ProviderRejected):
        llm.generate(system="s", blocks=["b"], schema=SourcedText, model="claude-sonnet-5-5")
    llm, _, _ = _claude(_resp('{"text": 1}'))
    with pytest.raises(InvalidModelOutput):
        llm.generate(system="s", blocks=["b"], schema=SourcedText, model="claude-sonnet-5-5")


def test_anthropic_vision_sends_base64_images(tmp_path: Path) -> None:
    img = tmp_path / "b.jpg"
    img.write_bytes(b"\xff\xd8\xff")
    llm, plain, _ = _claude(_resp(json.dumps({"text": "tahta", "source_ids": []})))
    llm.vision(images=[img], prompt="oku", schema=SourcedText, model="claude-haiku-5-5")
    content = plain.calls[0]["messages"][0]["content"]
    assert content[0]["type"] == "image" and content[0]["source"]["data"] == "/9j/"
    assert content[-1] == {"type": "text", "text": "oku"}


# --- Ortak adaptör sözleşmesi: aynı fixture iki LLM adaptöründen de geçer ---------------------

FIXTURE_DIR = Path(__file__).parent / "fixtures" / "llm"


def _gemini(raw: str, calls: list[dict[str, Any]]) -> Any:
    from app.ai.providers.gemini import GeminiLLM

    class Interactions:
        def create(self, **kw: Any) -> Any:
            calls.append(kw)
            usage = SimpleNamespace(
                total_input_tokens=1200,
                total_output_tokens=300,
                total_thought_tokens=500,
                total_cached_tokens=1000,
            )
            return SimpleNamespace(output_text=raw, usage=usage)

    llm = GeminiLLM("test-key")
    llm._client = SimpleNamespace(interactions=Interactions())
    return llm


@pytest.mark.parametrize("schema_name", ["ConsolidateOutput", "CardsOutput", "QuizOutput", "BoardOutput"])
@pytest.mark.parametrize("provider", ["gemini", "anthropic"])
def test_adapters_accept_same_fixture(provider: str, schema_name: str) -> None:
    from app.ai import schemas

    schema = getattr(schemas, schema_name)
    raw = (FIXTURE_DIR / f"{schema_name}.json").read_text(encoding="utf-8").replace('"@0"', '"s000"')
    raw = raw.replace('"@1"', '"s001"').replace('"@2"', '"s002"').replace('"@3"', '"s003"')
    if provider == "gemini":
        calls: list[dict[str, Any]] = []
        res = _gemini(raw, calls).generate(
            system="sys", blocks=["blok", "görev"], schema=schema, model="gemini-x"
        )
        assert calls[0]["response_format"]["schema"]["additionalProperties"] is False
        assert calls[0]["store"] is False
        assert (res.usage.input_tokens, res.usage.output_tokens, res.usage.cache_read_tokens) == (
            200,
            800,
            1000,
        )
    else:
        llm, _, beta = _claude(_resp(raw))
        res = llm.generate(system="sys", blocks=["blok", "görev"], schema=schema, model="claude-sonnet-5-5")
        assert beta.calls[0]["output_config"]["format"]["schema"]["additionalProperties"] is False
    assert isinstance(res.output, schema)


def test_gemini_invalid_output() -> None:
    with pytest.raises(InvalidModelOutput):
        _gemini('{"text": 3}', []).generate(system="s", blocks=["b"], schema=SourcedText, model="g")
