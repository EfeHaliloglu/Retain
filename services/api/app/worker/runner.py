"""Worker döngüsü: `python -m app.worker` (README §4.4).

`WORKER_CONCURRENCY` kadar iş parçacığı kuyruktan iş alır, aşamayı çalıştırır, sonucu kaydeder
ve `advance_session()` ile sıradaki işleri kuyruğa ekletir. Testler `run_until_idle()` ile aynı
mantığı tek iş parçacığında ve bekleme olmadan çalıştırır.
"""

from __future__ import annotations

import logging
import os
import signal
import socket
import threading
import time
import traceback
from collections.abc import Callable
from datetime import timedelta

from sqlalchemy import update
from sqlalchemy.orm import Session

from app import db as dbmod
from app.ai import pricing
from app.ai.providers import get_llm, get_stt
from app.ai.providers.base import RetryLater
from app.ai.providers.http import ProviderRejected
from app.config import get_settings
from app.models import Job
from app.worker import queue
from app.worker.orchestrator import advance_session
from app.worker.stages import audio, generate, regenerate, verify
from app.worker.stages.common import StageContext, StageError

log = logging.getLogger("retain.worker")

Stage = Callable[[Session, Job, StageContext], None]

STAGES: dict[str, Stage] = {
    "split": audio.split,
    "normalize": audio.normalize,
    "transcribe": audio.transcribe,
    "board": generate.board,
    "consolidate": generate.consolidate,
    "cards": generate.cards,
    "quiz": generate.quiz,
    "verify": verify.verify,
    "finalize": verify.finalize,
    "regenerate": regenerate.regenerate,
}


# Sağlayıcı çağıran (ücretli olabilecek) işler; bütçe aşılınca bunlar bekletilir.
AI_KINDS = frozenset({"transcribe", "board", "consolidate", "cards", "quiz", "verify", "regenerate"})
BUDGET_RECHECK_SECONDS = 600


def default_context(worker_id: str = "worker") -> StageContext:
    return StageContext(settings=get_settings(), stt=get_stt(), llm=get_llm(), worker_id=worker_id)


def run_one(db: Session, ctx: StageContext) -> Job | None:
    """Bir iş alır ve çalıştırır. İş yoksa None."""
    job = queue.claim(db, ctx.worker_id)
    if job is None:
        return None
    if job.kind in AI_KINDS and pricing.over_budget(db, ctx.settings.monthly_budget_usd):
        # İş kaybolmaz: deneme hakkı geri verilir, bütçe artınca veya ay dönünce devam eder.
        queue.postpone(db, job, BUDGET_RECHECK_SECONDS, pricing.BUDGET_EXCEEDED)
        log.warning("aylık bütçe aşıldı (%.2f $); %s bekletiliyor", ctx.settings.monthly_budget_usd, job.kind)
        return job
    stage = STAGES.get(job.kind)
    try:
        if stage is None:
            raise StageError(f"bilinmeyen iş türü: {job.kind}")
        stage(db, job, ctx)
        queue.complete(db, job)
        log.info("iş bitti: %s %s", job.kind, job.dedupe_key or job.session_id)
    except RetryLater as e:
        db.rollback()
        queue.postpone(db, job, e.retry_after, str(e))
        log.warning("iş ertelendi: %s (%s)", job.kind, e)
    except (StageError, ProviderRejected) as e:
        db.rollback()
        job.attempts = queue.MAX_ATTEMPTS  # tekrar denemek düzeltmez
        queue.fail(db, job, f"{type(e).__name__}: {e}")
        log.error("iş kalıcı başarısız: %s: %s", job.kind, e)
    except Exception as e:
        db.rollback()
        retry = queue.fail(db, job, f"{type(e).__name__}: {e}\n{traceback.format_exc(limit=5)}")
        log.exception("iş başarısız (%s): %s", "tekrar denenecek" if retry else "hak bitti", job.kind)
    if job.session_id is not None:
        advance_session(db, job.session_id)
    return job


def run_until_idle(db: Session, ctx: StageContext, *, max_jobs: int = 500, ignore_delay: bool = True) -> int:
    """Kuyrukta çalıştırılabilir iş kalmayana kadar çalıştırır (testler ve tek seferlik kullanım).
    `ignore_delay` geri çekilme beklemelerini atlar, böylece tekrar denemeler de sınanır."""
    done = 0
    while done < max_jobs:
        if ignore_delay:
            db.execute(update(Job).where(Job.status == "queued").values(run_after=queue.now()))
            db.commit()
        if run_one(db, ctx) is None:
            break
        done += 1
    return done


def _loop(worker_id: str, stop: threading.Event) -> None:
    settings = get_settings()
    factory = dbmod.session_factory()
    while True:
        try:
            ctx = default_context(worker_id)
            break
        except Exception:
            # Ör. sağlayıcı anahtarı eksik: süreci düşürmek yerine bekle; API çalışmaya devam eder.
            log.exception("sağlayıcılar kurulamadı; 30 s sonra tekrar denenecek")
            if stop.wait(30):
                return
    last_reap = 0.0
    while not stop.is_set():
        try:
            with factory() as db:
                if time.monotonic() - last_reap > 60:
                    n = queue.reap_stale(db, timedelta(minutes=settings.job_lock_timeout_minutes))
                    if n:
                        log.warning("%d takılı iş kuyruğa geri alındı", n)
                    last_reap = time.monotonic()
                if run_one(db, ctx) is None:
                    stop.wait(settings.worker_poll_seconds)
        except Exception:
            log.exception("worker döngüsünde beklenmeyen hata")
            stop.wait(5)


def _resume_budget_waits() -> None:
    """Bütçe artırılıp worker yeniden başlatıldığında bekleyen işler 10 dakika beklemesin."""
    try:
        with dbmod.session_factory()() as db:
            res = db.execute(
                update(Job)
                .where(Job.status == "queued", Job.error == pricing.BUDGET_EXCEEDED)
                .values(run_after=queue.now())
            )
            db.commit()
            n = res.rowcount or 0  # type: ignore[attr-defined]
        if n:
            log.info("bütçe nedeniyle bekleyen %d iş yeniden denenecek", n)
    except Exception:
        log.exception("bütçe bekleyen işler kontrol edilemedi")


def main() -> None:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    stop = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    base = f"{socket.gethostname()}:{os.getpid()}"
    threads = [
        threading.Thread(target=_loop, args=(f"{base}:{i}", stop), daemon=True)
        for i in range(max(1, settings.worker_concurrency))
    ]
    for t in threads:
        t.start()
    _resume_budget_waits()
    log.info("worker başladı: %d iş parçacığı", len(threads))
    while not stop.is_set():
        stop.wait(1)
    for t in threads:
        t.join(timeout=30)
