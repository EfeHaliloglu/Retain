"""Dosya depolama (README §4.6). Yollar yalnızca UUID'lerden ve sıra numaralarından kurulur;
kullanıcıdan gelen dosya adı hiçbir zaman yola girmez. Veritabanında `STORAGE_DIR`'e göre
göreli yol tutulur, böylece depolama klasörü taşınabilir."""

from __future__ import annotations

import hashlib
import os
import shutil
import uuid
from pathlib import Path
from typing import BinaryIO

from app.config import get_settings
from app.errors import Problem

CHUNK = 1024 * 1024

AUDIO_TYPES: dict[str, str] = {
    "audio/mp4": "m4a",
    "audio/m4a": "m4a",
    "audio/x-m4a": "m4a",
    "audio/aac": "aac",
    "audio/aacp": "aac",
    "audio/x-aac": "aac",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/flac": "flac",
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/webm": "webm",
}
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}


def root() -> Path:
    return Path(get_settings().storage_dir)


def session_dir(session_id: uuid.UUID) -> Path:
    return root() / str(session_id)


def abs_path(rel: str) -> Path:
    p = (root() / rel).resolve()
    if root().resolve() not in p.parents:
        raise ValueError(f"depolama dışına çıkan yol: {rel}")
    return p


def rel_path(p: Path) -> str:
    return p.resolve().relative_to(root().resolve()).as_posix()


def audio_ext(content_type: str | None) -> str:
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct not in AUDIO_TYPES:
        raise Problem(415, "unsupported_media_type", "Desteklenmeyen ses türü", f"içerik türü: {ct or '?'}")
    return AUDIO_TYPES[ct]


def save_stream(src: BinaryIO, dest: Path, max_bytes: int) -> tuple[str, int]:
    """Akışı önce geçici dosyaya yazar, boyutu ve sha256'yı yolda hesaplar, sonra yerine taşır.
    Sınır aşılırsa yarım dosya bırakmaz."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f".{dest.name}.{uuid.uuid4().hex}.part")
    h = hashlib.sha256()
    total = 0
    try:
        with tmp.open("wb") as out:
            while chunk := src.read(CHUNK):
                total += len(chunk)
                if total > max_bytes:
                    raise Problem(
                        413, "too_large", "Dosya çok büyük", f"en fazla {max_bytes // (1024 * 1024)} MB"
                    )
                h.update(chunk)
                out.write(chunk)
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)
    return h.hexdigest(), total


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        while chunk := f.read(CHUNK):
            h.update(chunk)
    return h.hexdigest()


def delete_session_files(session_id: uuid.UUID) -> None:
    shutil.rmtree(session_dir(session_id), ignore_errors=True)
