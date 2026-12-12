"""Prompt dosyaları. Dosya adı aynı zamanda `prompt_version` değeridir (ör. `cards.v1`);
prompt'un anlamı değişince yeni sürüm dosyası açılır, eskisi silinmez."""

from __future__ import annotations

from functools import cache
from pathlib import Path

PROMPTS = Path(__file__).resolve().parent / "prompts"


@cache
def load_prompt(version: str) -> str:
    return (PROMPTS / f"{version}.md").read_text(encoding="utf-8").strip()
