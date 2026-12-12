# /// script
# requires-python = ">=3.12"
# dependencies = ["google-genai", "python-dotenv"]
# ///
"""Gemini Interactions API duman testi.

Çalıştırma (repo kökünden):  uv run scripts/gemini_smoke.py
Anahtar infra/.env içindeki GEMINI_API_KEY'den okunur; ekrana basılmaz.
"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from google import genai

sys.stdout.reconfigure(encoding="utf-8")  # Windows konsolunda Türkçe karakterler için
load_dotenv(Path(__file__).resolve().parent.parent / "infra" / ".env")

if not os.environ.get("GEMINI_API_KEY"):
    sys.exit("GEMINI_API_KEY bulunamadı. https://aistudio.google.com/apikey adresinden oluşturup infra/.env içine yaz.")

model = os.environ.get("LLM_MODEL_SMART", "gemini-4-hydrogen")
client = genai.Client()

interaction = client.interactions.create(
    model=model,
    input=(
        "Retain adlı bir ders notu uygulaması için tek cümlelik, Türkçe bir "
        "karşılama mesajı yaz. Ardından fizikte 'boyut analizi' kavramını "
        "bir öğrenciye iki cümleyle açıkla."
    ),
    store=False,
)

print(f"model: {model}")
print("-" * 40)
print(interaction.output_text)
