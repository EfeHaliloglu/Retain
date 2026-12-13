"""Claude sağlayıcısı (README §5.1, `LLM_PROVIDER=anthropic`).

- Yapılandırılmış çıktı: `output_config.format = {"type": "json_schema", ...}`; yanıt yine aynı
  Pydantic modeliyle doğrulanır.
- Prompt önbelleği: transkript bloğu (ilk blok) `cache_control` ile işaretlenir; aynı oturumun
  `consolidate`, `cards`, `quiz` çağrıları onu önbellekten okur.
- SDK'nın kendi tekrar denemesi kapalı (`max_retries=0`): 429/529'da kuyruk `retry-after`'a uyar.
- Reddetme (`stop_reason: "refusal"`) için destekleyen modellerde sunucu tarafı yedek model
  (`fallbacks: "default"`) açıktır.
"""

from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.ai.providers.base import LlmResult, M, Usage
from app.ai.providers.gemini import InvalidModelOutput
from app.ai.providers.http import ProviderRejected, translate
from app.ai.schemas import strict_schema

MAX_TOKENS = 16_000
FALLBACK_BETA = "server-side-fallback-2026-07-01"
FALLBACK_MODELS = ("claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5")


class AnthropicLLM:
    name = "anthropic"

    def __init__(self, api_key: str) -> None:
        import anthropic

        if not api_key:
            raise ValueError("ANTHROPIC_API_KEY boş")
        self._client = anthropic.Anthropic(api_key=api_key, max_retries=0, timeout=600)

    def _create(
        self, *, model: str, schema: type[M], system: str | None, content: list[dict[str, Any]]
    ) -> LlmResult[M]:
        kwargs: dict[str, Any] = {
            "model": model,
            "max_tokens": MAX_TOKENS,
            "messages": [{"role": "user", "content": content}],
            "output_config": {"format": {"type": "json_schema", "schema": strict_schema(schema)}},
        }
        if system:
            kwargs["system"] = system
        try:
            if model.startswith(FALLBACK_MODELS):
                resp = self._client.beta.messages.create(betas=[FALLBACK_BETA], fallbacks="default", **kwargs)
            else:
                resp = self._client.messages.create(**kwargs)
        except Exception as e:
            raise translate(e) from e

        if resp.stop_reason == "refusal":
            details = getattr(resp, "stop_details", None)
            raise ProviderRejected(200, f"model reddetti: {getattr(details, 'category', None)}")
        if resp.stop_reason == "max_tokens":
            raise InvalidModelOutput(f"{schema.__name__}: çıktı max_tokens sınırında kesildi")
        raw = next((b.text for b in resp.content if b.type == "text"), "")
        try:
            output = schema.model_validate_json(raw)
        except ValidationError as e:
            raise InvalidModelOutput(f"{schema.__name__}: {e.error_count()} hata; {raw[:200]!r}") from e
        u = resp.usage
        usage = Usage(
            "anthropic",
            getattr(resp, "model", model),
            input_tokens=u.input_tokens or 0,
            output_tokens=u.output_tokens or 0,
            cache_read_tokens=getattr(u, "cache_read_input_tokens", 0) or 0,
            cache_write_tokens=getattr(u, "cache_creation_input_tokens", 0) or 0,
        )
        return LlmResult(output=output, usage=usage, raw=raw)

    def generate(self, *, system: str, blocks: list[str], schema: type[M], model: str) -> LlmResult[M]:
        content: list[dict[str, Any]] = [{"type": "text", "text": b} for b in blocks]
        if len(content) > 1:
            content[0]["cache_control"] = {"type": "ephemeral"}  # transkript bloğu
        return self._create(model=model, schema=schema, system=system, content=content)

    def vision(self, *, images: list[Path], prompt: str, schema: type[M], model: str) -> LlmResult[M]:
        content: list[dict[str, Any]] = [
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": "image/jpeg",
                    "data": base64.standard_b64encode(p.read_bytes()).decode(),
                },
            }
            for p in images
        ]
        content.append({"type": "text", "text": prompt})
        return self._create(model=model, schema=schema, system=None, content=content)
