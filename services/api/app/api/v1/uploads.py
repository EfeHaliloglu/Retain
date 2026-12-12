"""Yüklemeler: ses segmentleri, içe aktarılan dosya, tahta fotoğrafları, işaretler ve notlar
(README §4.2, §4.7). Bütün yüklemeler idempotenttir; telefon ağ kesilince aynı isteği tekrar
gönderebilir."""

from __future__ import annotations

import io
import os
import uuid
from typing import Annotated

from fastapi import APIRouter, File, Form, Request, Response, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import delete, select

from app import storage
from app.api.v1.schemas import BookmarkIn, BookmarkOut, ImageOut, NoteIn, NoteOut, SegmentOut, SessionOut
from app.api.v1.sessions import get_session_or_404
from app.auth import DbDep, DeviceDep
from app.config import get_settings
from app.errors import Problem
from app.ids import uuid7
from app.models import AudioSegment, BoardImage, Bookmark, Note, StudySession, Tombstone
from app.worker.orchestrator import advance_session

router = APIRouter(prefix="/sessions", tags=["yüklemeler"])

MB = 1024 * 1024
MULTIPART_OVERHEAD = 64 * 1024
MAX_IMAGE_PIXELS = 40_000_000  # sıkıştırma bombasına karşı (~ 8000×5000)
IMAGE_LONG_EDGE = 2000


def _check_length(request: Request, limit_mb: int) -> None:
    """Gövde tamamen alınmadan önce, bildirilen boyut sınırı açıkça aşıyorsa reddet."""
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > limit_mb * MB + MULTIPART_OVERHEAD:
        raise Problem(413, "too_large", "Dosya çok büyük", f"en fazla {limit_mb} MB")


def _check_sha(expected: str | None, actual: str) -> None:
    if expected and expected.lower() != actual:
        raise Problem(400, "checksum_mismatch", "Dosya bozuk geldi", "sha256 tutmuyor; tekrar gönder.")


def _writable(s: StudySession) -> None:
    if s.status not in ("recording", "uploading"):
        raise Problem(409, "session_locked", "Oturum işleniyor", f"durum: {s.status}")


@router.put("/{session_id}/segments/{seq}", response_model=SegmentOut)
def put_segment(
    session_id: uuid.UUID,
    seq: int,
    request: Request,
    response: Response,
    db: DbDep,
    _device: DeviceDep,
    file: Annotated[UploadFile, File()],
    offset_ms: Annotated[int, Form(ge=0)],
    duration_ms: Annotated[int, Form(ge=0)],
    sha256: Annotated[str, Form(min_length=64, max_length=64)],
) -> AudioSegment:
    """Aynı `seq` ve aynı hash gelirse `200`, yeni ise `201`, farklı hash gelirse `409`."""
    if seq < 0 or seq > 10_000:
        raise Problem(422, "bad_seq", "Geçersiz sıra numarası")
    _check_length(request, get_settings().max_segment_mb)
    s = get_session_or_404(db, session_id)
    existing = db.scalar(select(AudioSegment).where(AudioSegment.session_id == s.id, AudioSegment.seq == seq))
    if existing is not None:
        if existing.sha256 == sha256.lower():
            return existing
        raise Problem(409, "segment_conflict", "Bu parça farklı içerikle zaten yüklenmiş", f"seq={seq}")
    _writable(s)
    ext = storage.audio_ext(file.content_type)
    incoming = storage.session_dir(s.id) / "incoming" / f"{uuid.uuid4().hex}.{ext}"
    digest, size = storage.save_stream(file.file, incoming, get_settings().max_segment_mb * MB)
    try:
        _check_sha(sha256, digest)
        final = storage.session_dir(s.id) / "audio" / f"{seq:04d}.{ext}"
        final.parent.mkdir(parents=True, exist_ok=True)
        os.replace(incoming, final)
    finally:
        incoming.unlink(missing_ok=True)
    seg = AudioSegment(
        id=uuid7(),
        session_id=s.id,
        seq=seq,
        path=storage.rel_path(final),
        offset_ms=offset_ms,
        duration_ms=duration_ms,
        sha256=digest,
        bytes=size,
    )
    db.add(seg)
    db.commit()
    response.status_code = 201
    advance_session(db, s.id)
    return seg


@router.put("/{session_id}/import", response_model=SessionOut)
def put_import(
    session_id: uuid.UUID,
    request: Request,
    db: DbDep,
    _device: DeviceDep,
    file: Annotated[UploadFile, File()],
    sha256: Annotated[str, Form(min_length=64, max_length=64)],
    duration_ms: Annotated[int | None, Form(ge=0)] = None,
) -> StudySession:
    """Telefonda kaydedilmemiş tek parça ses dosyası (ör. başka uygulamadan paylaşılan kayıt).
    Sunucu dosyayı ~5 dakikalık segmentlere böler (README §4.5)."""
    limit = get_settings().max_import_mb
    _check_length(request, limit)
    s = get_session_or_404(db, session_id)
    if s.import_sha256 == sha256.lower():
        return s
    _writable(s)
    if s.import_path or db.scalar(select(AudioSegment.id).where(AudioSegment.session_id == s.id).limit(1)):
        raise Problem(409, "import_conflict", "Bu oturuma zaten ses eklenmiş")
    ext = storage.audio_ext(file.content_type)
    dest = storage.session_dir(s.id) / "import" / f"source.{ext}"
    digest, _size = storage.save_stream(file.file, dest, limit * MB)
    if digest != sha256.lower():
        dest.unlink(missing_ok=True)
        _check_sha(sha256, digest)
    s.import_path = storage.rel_path(dest)
    s.import_sha256 = digest
    if duration_ms is not None:
        s.duration_ms = duration_ms
    db.commit()
    db.refresh(s)
    return s


def _reencode(data: bytes) -> bytes:
    """Fotoğrafı yeniden kodlar: EXIF (konum dahil) atılır, yön düzeltilir, uzun kenar 2000 px."""
    try:
        Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
        with Image.open(io.BytesIO(data)) as im:
            im.verify()
        with Image.open(io.BytesIO(data)) as im:
            im = ImageOps.exif_transpose(im)
            im = im.convert("RGB")
            im.thumbnail((IMAGE_LONG_EDGE, IMAGE_LONG_EDGE))
            out = io.BytesIO()
            im.save(out, "JPEG", quality=85, optimize=True)
            return out.getvalue()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError) as e:
        raise Problem(415, "bad_image", "Görsel okunamadı", type(e).__name__) from e


@router.put("/{session_id}/images/{image_id}", response_model=ImageOut)
def put_image(
    session_id: uuid.UUID,
    image_id: uuid.UUID,
    request: Request,
    response: Response,
    db: DbDep,
    _device: DeviceDep,
    file: Annotated[UploadFile, File()],
    at_ms: Annotated[int | None, Form(ge=0)] = None,
) -> BoardImage:
    limit = get_settings().max_image_mb
    _check_length(request, limit)
    s = get_session_or_404(db, session_id)
    existing = db.get(BoardImage, image_id)
    if existing is not None:
        if existing.session_id != s.id:
            raise Problem(409, "image_conflict", "Bu kimlik başka bir oturumda kullanılmış")
        return existing
    _writable(s)
    ct = (file.content_type or "").split(";")[0].strip().lower()
    if ct not in storage.IMAGE_TYPES:
        raise Problem(415, "unsupported_media_type", "Desteklenmeyen görsel türü", ct or "?")
    raw = file.file.read(limit * MB + 1)
    if len(raw) > limit * MB:
        raise Problem(413, "too_large", "Dosya çok büyük", f"en fazla {limit} MB")
    jpeg = _reencode(raw)
    dest = storage.session_dir(s.id) / "images" / f"{image_id}.jpg"
    digest, _ = storage.save_stream(io.BytesIO(jpeg), dest, limit * MB)
    img = BoardImage(id=image_id, session_id=s.id, path=storage.rel_path(dest), at_ms=at_ms, sha256=digest)
    db.add(img)
    db.commit()
    response.status_code = 201
    advance_session(db, s.id)
    return img


@router.put("/{session_id}/bookmarks", response_model=list[BookmarkOut])
def put_bookmarks(
    session_id: uuid.UUID, body: list[BookmarkIn], db: DbDep, _device: DeviceDep
) -> list[Bookmark]:
    """İşaret listesini toptan değiştirir."""
    s = get_session_or_404(db, session_id)
    if len(body) > 500:
        raise Problem(422, "too_many", "Çok fazla işaret", "en fazla 500")
    db.execute(delete(Bookmark).where(Bookmark.session_id == s.id))
    rows = [Bookmark(id=b.id or uuid7(), session_id=s.id, at_ms=b.at_ms, note=b.note) for b in body]
    db.add_all(rows)
    db.commit()
    return sorted(rows, key=lambda b: b.at_ms)


@router.put("/{session_id}/notes", response_model=list[NoteOut])
def put_notes(session_id: uuid.UUID, body: list[NoteIn], db: DbDep, _device: DeviceDep) -> list[Note]:
    """Not listesini toptan değiştirir. Değişmeyen notlara dokunulmaz, böylece senkronda boşuna
    yeniden gönderilmezler; listede olmayan notlar silinir."""
    s = get_session_or_404(db, session_id)
    limit = get_settings().max_note_chars
    if len(body) > 1000:
        raise Problem(422, "too_many", "Çok fazla not", "en fazla 1000")
    for n in body:
        if len(n.text) > limit:
            raise Problem(422, "note_too_long", "Not çok uzun", f"en fazla {limit} karakter")
    ids = [n.id for n in body]
    if len(set(ids)) != len(ids):
        raise Problem(422, "duplicate_id", "Aynı not kimliği iki kez geçiyor")
    foreign = db.scalar(select(Note.id).where(Note.id.in_(ids), Note.session_id != s.id).limit(1))
    if foreign is not None:
        raise Problem(409, "note_conflict", "Bu not kimliği başka bir oturumda", str(foreign))

    current = {n.id: n for n in db.scalars(select(Note).where(Note.session_id == s.id))}
    for n in body:
        row = current.pop(n.id, None)
        if row is None:
            db.add(Note(id=n.id, session_id=s.id, at_ms=n.at_ms, text=n.text))
        elif row.text != n.text or row.at_ms != n.at_ms:
            row.text, row.at_ms = n.text, n.at_ms
    removed = list(current.values())
    for row in removed:
        db.delete(row)
    if removed:
        db.add_all(Tombstone(entity="notes", entity_id=r.id) for r in removed)
    db.commit()
    return list(
        db.scalars(
            select(Note).where(Note.session_id == s.id).order_by(Note.at_ms.nulls_last(), Note.created_at)
        )
    )
