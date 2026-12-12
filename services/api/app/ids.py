"""UUIDv7 (RFC 9562): zamana göre sıralanabilen kimlikler.

Python 3.14'te `uuid.uuid7()` var; 3.12 desteği için burada küçük bir uygulama tutulur.
Mobil taraftaki `src/lib/uuid7.ts` ile aynı biçimi üretir.
"""

from __future__ import annotations

import os
import secrets
import threading
import time
import uuid

_lock = threading.Lock()
_last_ms = -1
_counter = 0


def uuid7(ms: int | None = None) -> uuid.UUID:
    """Aynı süreçte art arda üretilen kimlikler kesin artan sıradadır (RFC 9562 §6.2, yöntem 1:
    aynı milisaniyede `rand_a` 12 bitlik sayaç olarak kullanılır)."""
    global _last_ms, _counter
    with _lock:
        ts = (time.time_ns() // 1_000_000 if ms is None else ms) & ((1 << 48) - 1)
        if ts <= _last_ms and ms is None:
            _counter += 1
            if _counter > 0x0FFF:  # milisaniyede 4096'dan fazla: zamanı bir ileri al
                _last_ms += 1
                _counter = 0
            ts = _last_ms
        else:
            _last_ms = max(_last_ms, ts)
            _counter = int.from_bytes(os.urandom(2), "big") & 0x01FF  # sayaca taşma payı bırak
        rand_a = _counter
    rand_b = int.from_bytes(os.urandom(8), "big") & ((1 << 62) - 1)
    value = (ts << 80) | (0x7 << 76) | (rand_a << 64) | (0b10 << 62) | rand_b
    return uuid.UUID(int=value)


def new_token() -> str:
    """Cihaz token'ı: 32 bayt rastgele, URL'de güvenli."""
    return secrets.token_urlsafe(32)
