"""AI çıktı şemaları (README §5.3). Doğruluk kaynağı bu Pydantic modelleridir: sağlayıcıya
`strict_schema()` ile JSON Schema olarak gider, yanıt aynı modelle yeniden doğrulanır."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --------------------------------------------------------------------------- consolidate


class Chapter(Strict):
    title: str
    start_id: str
    end_id: str
    summary: str


class SourcedText(Strict):
    text: str
    source_ids: list[str]


class ConceptOut(Strict):
    term: str
    definition: str
    example: str | None
    importance: Literal[1, 2, 3]
    source_ids: list[str]


class Formula(Strict):
    latex: str
    meaning: str
    source_ids: list[str]


class ActionItem(Strict):
    task: str
    owner: str | None
    due: str | None
    source_ids: list[str]


class Meeting(Strict):
    decisions: list[SourcedText]
    action_items: list[ActionItem]
    open_questions: list[SourcedText]


class ConsolidateOutput(Strict):
    title: str
    tldr: str
    chapters: list[Chapter]
    key_points: list[SourcedText]
    concepts: list[ConceptOut]
    formulas: list[Formula]
    meeting: Meeting | None


# --------------------------------------------------------------------------- cards, quiz, verify


class CardOut(Strict):
    concept_term: str | None
    type: Literal["basic", "cloze", "reverse"]
    front: str
    back: str
    extra: str | None
    bloom: Literal["remember", "understand", "apply"]
    source_ids: list[str] = Field(min_length=1)
    covers_bookmark: str | None


class CardsOutput(Strict):
    cards: list[CardOut]


class RewriteOutput(Strict):
    """Tek kartın yeniden yazımı (S3, `rewrite.v1`)."""

    front: str
    back: str
    extra: str | None


class AskOutput(Strict):
    """Derse sor cevabı (S11, `ask.v1`). Atıflar metnin içinde `[s014]` biçiminde."""

    answer_md: str
    found: bool


class QuizItemOut(Strict):
    type: Literal["mcq", "true_false", "cloze"]
    prompt: str
    options: list[str] | None
    correct_index: int | None
    answer_text: str | None
    explanation: str
    source_ids: list[str]


class QuizOutput(Strict):
    items: list[QuizItemOut]


class Verdict(Strict):
    item_id: str
    verdict: Literal["supported", "partial", "unsupported"]
    note: str | None


class VerifyOutput(Strict):
    verdicts: list[Verdict]


# --------------------------------------------------------------------------- tahta fotoğrafı (§5.9)


class BoardOutput(Strict):
    content_md: str
    latex: list[str]
    uncertain: bool


# --------------------------------------------------------------------------- şema dönüştürücü

_DROP_KEYS = {"title", "default", "minLength", "maxLength", "minItems", "maxItems", "pattern", "format"}


def strict_schema(model: type[BaseModel]) -> dict[str, Any]:
    """Pydantic şemasını sağlayıcılara uygun katı JSON Schema'ya çevirir.

    - `$ref`/`$defs` satır içine açılır.
    - `anyOf: [X, null]` → `type: [X, "null"]` (Claude ve Gemini ikisi de destekler).
    - Her nesnede `additionalProperties: false` ve bütün alanlar `required`.
    - İki sağlayıcının tutarlı desteklemediği kısıtlar atılır; yanıt zaten Pydantic ile
      yeniden doğrulandığı için bu kısıtlar kaybolmaz, yalnızca sağlayıcıya söylenmez.
    """

    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, list):
            return [walk(v) for v in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return walk(defs[node["$ref"].split("/")[-1]])
        if "anyOf" in node:
            variants = [walk(v) for v in node["anyOf"]]
            non_null = [v for v in variants if v.get("type") != "null"]
            if len(variants) == 2 and len(non_null) == 1:
                merged = dict(non_null[0])
                t = merged.get("type")
                if t == "object":
                    return {"anyOf": variants}  # nesne | null: anyOf olarak kalır
                if isinstance(t, str):
                    merged["type"] = [t, "null"]
                elif "enum" in merged:
                    merged["enum"] = [*merged["enum"], None]
                return merged
            return {"anyOf": variants}
        # `properties` içindeki anahtarlar alan adıdır (ör. `title`), şema anahtar kelimesi değil.
        out = {
            k: ({name: walk(sub) for name, sub in v.items()} if k == "properties" else walk(v))
            for k, v in node.items()
            if k not in _DROP_KEYS
        }
        if "const" in out:
            out["enum"] = [out.pop("const")]
        if out.get("type") == "object":
            out["additionalProperties"] = False
            out["required"] = list(out.get("properties", {}).keys())
        return out

    return walk(schema)
