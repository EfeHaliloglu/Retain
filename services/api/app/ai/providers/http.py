"""Sağlayıcı hatalarını kuyruğun anlayacağı biçime çevirir.

- 429 (kota) ve 503/529 (yoğunluk) → `RetryLater`: iş hak düşmeden bekletilir.
- 408/5xx → olduğu gibi yükselir: kuyruk geri çekilmeyle tekrar dener.
- Kredi/fatura hatası (402 veya "credit balance is too low" gibi 4xx) → `RetryLater` (1 saat,
  `billing`): kredi yüklenince iş kendiliğinden sürer, hak düşmez.
- Diğer 4xx (geçersiz istek, anahtar hatalı) → `ProviderRejected`: tekrar denemek düzeltmez,
  iş ilk denemede kalıcı başarısız olur.

SDK'ların hata sınıfları sürümden sürüme değiştiği için sınıfa değil HTTP koduna bakılır.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from app.ai.providers.base import RetryLater

DEFAULT_WAIT = {429: 60.0, 503: 30.0, 529: 30.0}
MAX_WAIT = 24 * 3600.0
BILLING_WAIT = 3600.0
_BILLING = re.compile(
    r"credit balance|billing|insufficient[_ ]quota|payment required|purchase credits", re.IGNORECASE
)
# Başlık yoksa gövdeden: Gemini "Please retry in 23h16m38s" / "retry in 12.5s" ve
# google.rpc.RetryInfo `"retryDelay": "34s"` yazıyor. Günlük kota dolunca bekleme saatlerce sürer;
# varsayılan 60 s ile iş gün boyu boşuna denenirdi.
_RETRY_IN = re.compile(r"retry in\s+(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?", re.IGNORECASE)
_RETRY_DELAY = re.compile(r"retryDelay[\"']?\s*[:=]\s*[\"']?([\d.]+)s")


class ProviderRejected(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"{status}: {message}")
        self.status = status


def status_of(exc: BaseException) -> int | None:
    for attr in ("status_code", "code", "status"):
        v = getattr(exc, attr, None)
        if isinstance(v, int) and 100 <= v < 600:
            return v
    for attr in ("response", "raw_response"):
        r = getattr(exc, attr, None)
        v = getattr(r, "status_code", None)
        if isinstance(v, int):
            return v
    return None


def headers_of(exc: BaseException) -> Mapping[str, str]:
    for attr in ("response", "raw_response"):
        h = getattr(getattr(exc, attr, None), "headers", None)
        if h is not None:
            return h
    return {}


def _wait_from_message(message: str) -> float | None:
    if m := _RETRY_IN.search(message):
        h, mi, sec = m.groups()
        if h or mi or sec:
            return int(h or 0) * 3600 + int(mi or 0) * 60 + float(sec or 0)
    if m := _RETRY_DELAY.search(message):
        return float(m.group(1))
    return None


def retry_after(headers: Mapping[str, str], status: int, message: str = "") -> float:
    raw: Any = headers.get("retry-after") or headers.get("Retry-After")
    try:
        wait = float(raw)
    except (TypeError, ValueError):
        wait = _wait_from_message(message) or DEFAULT_WAIT.get(status, 30.0)
    return min(MAX_WAIT, max(1.0, wait))


def check(status: int, headers: Mapping[str, str], message: str) -> None:
    """Başarılı değilse uygun istisnayı yükseltir."""
    if status < 400:
        return
    if status in DEFAULT_WAIT:
        wait = retry_after(headers, status, message)
        reason = "overloaded" if status != 429 else "quota_exhausted" if wait > 3600 else "rate_limited"
        raise RetryLater(wait, reason)
    if status == 402 or (400 <= status < 500 and _BILLING.search(message)):
        raise RetryLater(BILLING_WAIT, "billing")
    if status == 408 or status >= 500:
        raise ConnectionError(f"sağlayıcı hatası {status}: {message[:300]}")
    raise ProviderRejected(status, message[:500])


def translate(exc: BaseException) -> BaseException:
    """SDK istisnasını çevirir; tanınmıyorsa olduğu gibi döner."""
    status = status_of(exc)
    if status is None:
        return exc
    try:
        check(status, headers_of(exc), str(exc))
    except (RetryLater, ConnectionError, ProviderRejected) as translated:
        return translated
    return exc
