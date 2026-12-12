"""`regenerate` işi (README §4.2): hazır bir oturumun özetini, kartlarını veya testini isteğe bağlı
kullanıcı talimatıyla yeniden üretir. Oturum `ready`/`partial` kalır; telefon değişiklikleri
senkronla alır. Arayüzü Faz 7'de gelir."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import Job
from app.worker.stages import generate, verify
from app.worker.stages.common import StageContext, StageError

TARGETS = ("summary", "cards", "quiz")


def regenerate(db: Session, job: Job, ctx: StageContext) -> None:
    target = (job.payload or {}).get("target")
    if target == "summary":
        generate.consolidate(db, job, ctx)
    elif target == "cards":
        generate.cards(db, job, ctx)
        verify.verify(db, job, ctx)
    elif target == "quiz":
        generate.quiz(db, job, ctx)
        verify.verify(db, job, ctx)
    else:
        raise StageError(f"bilinmeyen yeniden üretim hedefi: {target!r}")
