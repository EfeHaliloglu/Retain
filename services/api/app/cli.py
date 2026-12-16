"""Yönetim komutları: `python -m app.cli <komut>` (README §4.7, §10.3).

pair --name "Telefonum"   yeni cihaz token'ı üretir, QR kodunu terminale basar, pair.png kaydeder
devices                   eşleşmiş cihazları listeler
revoke <device_id>        cihazın token'ını iptal eder
migrate                   veritabanını son şemaya getirir (alembic upgrade head)
run-jobs                  kuyrukta bekleyen işleri bir kez çalıştırır (hata ayıklama için)
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tarfile
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import segno
from sqlalchemy import select

from app import db as dbmod
from app import storage
from app.auth import hash_token
from app.config import get_settings
from app.ids import new_token, uuid7
from app.models import Device, StudySession


def _out(text: str) -> None:
    sys.stdout.write(text + "\n")


def cmd_pair(args: argparse.Namespace) -> int:
    settings = get_settings()
    token = new_token()
    payload = json.dumps(
        {"v": 1, "url": args.url or settings.public_base_url, "token": token}, separators=(",", ":")
    )
    qr = segno.make(payload, error="m")
    out = Path(args.png)
    qr.save(str(out), scale=8, border=2)  # önce dosya: yazılamazsa cihaz kaydı da oluşmaz
    with dbmod.session_factory()() as db:
        device = Device(id=uuid7(), name=args.name, token_hash=hash_token(token))
        db.add(device)
        db.commit()
        device_id = device.id
    _out(f"Cihaz eklendi: {args.name} ({device_id})")
    _out(f"Sunucu adresi: {args.url or settings.public_base_url}")
    _out("Telefondaki Retain uygulamasında 'QR ile eşleştir' deyip aşağıdaki kodu okut:\n")
    qr.terminal(compact=True)
    _out(f"\nQR görseli: {out.resolve()}  (token içerir; eşleştirmeden sonra sil, paylaşma)")
    if args.show_token:
        _out(f"Token (elle giriş için): {token}")
    return 0


def cmd_devices(_args: argparse.Namespace) -> int:
    with dbmod.session_factory()() as db:
        rows = db.scalars(select(Device).order_by(Device.created_at)).all()
    if not rows:
        _out("Eşleşmiş cihaz yok. `python -m app.cli pair --name Telefonum` ile ekle.")
    for d in rows:
        state = "iptal" if d.revoked_at else "etkin"
        seen = d.last_seen_at.isoformat(timespec="minutes") if d.last_seen_at else "hiç"
        _out(f"{d.id}  {state:5}  son görülme: {seen:16}  {d.name}")
    return 0


def cmd_revoke(args: argparse.Namespace) -> int:
    with dbmod.session_factory()() as db:
        d = db.get(Device, uuid.UUID(args.device_id))
        if d is None:
            _out("Cihaz bulunamadı.")
            return 1
        d.revoked_at = datetime.now(UTC)
        db.commit()
    _out(f"İptal edildi: {d.name}")
    return 0


def cmd_migrate(_args: argparse.Namespace) -> int:
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(cfg, "head")
    return 0


def cmd_run_jobs(_args: argparse.Namespace) -> int:
    from app.worker.runner import default_context, run_until_idle

    with dbmod.session_factory()() as db:
        n = run_until_idle(db, default_context("cli"), ignore_delay=False)
    _out(f"{n} iş çalıştırıldı.")
    return 0


def cmd_budget(args: argparse.Namespace) -> int:
    from app.ai import pricing

    settings = get_settings()
    with dbmod.session_factory()() as db:
        spent = pricing.month_spend(db, args.month)
    start, _ = pricing.month_bounds(args.month)
    limit = settings.monthly_budget_usd
    _out(
        f"{start:%Y-%m}: harcanan ~{spent:.4f} $ / bütçe {limit:.2f} $"
        if limit > 0
        else f"{start:%Y-%m}: ~{spent:.4f} $ (sınır yok)"
    )
    if limit > 0 and spent >= limit:
        _out("Bütçe aşıldı: AI işleri bekliyor. MONTHLY_BUDGET_USD'yi artırıp worker'ı yeniden başlat.")
    return 0


def _pg_dump_url(database_url: str) -> str:
    return database_url.replace("postgresql+psycopg://", "postgresql://", 1)


def cmd_backup(args: argparse.Namespace) -> int:
    """Veritabanı (`pg_dump`) ve depolama dizinini (`storage.tar.gz`) yedekler (Faz 9.4)."""
    settings = get_settings()
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    dest = Path(args.out) if args.out else Path(f"retain-backup-{stamp}")
    dest.mkdir(parents=True, exist_ok=True)

    if not args.skip_db:
        pg_dump = shutil.which("pg_dump")
        if pg_dump is None:
            _out("Uyarı: `pg_dump` bulunamadı; veritabanı yedeği atlandı (--skip-db ile susturulabilir).")
        else:
            sql_file = dest / "db.sql"
            res = subprocess.run(  # noqa: S603
                [
                    pg_dump,
                    "--no-owner",
                    "--no-privileges",
                    "-f",
                    str(sql_file),
                    _pg_dump_url(settings.database_url),
                ],
                check=False,
                capture_output=True,
                text=True,
            )
            if res.returncode != 0:
                _out(f"pg_dump başarısız: {res.stderr.strip()}")
                return 1
            _out(f"Veritabanı yedeği: {sql_file.resolve()} ({sql_file.stat().st_size} bayt)")

    store = storage.root()
    archive = dest / "storage.tar.gz"
    if store.exists():
        with tarfile.open(archive, "w:gz") as tar:
            tar.add(store, arcname="storage")
        _out(f"Depolama yedeği: {archive.resolve()} ({archive.stat().st_size} bayt)")
    else:
        _out(f"Depolama dizini yok ({store}); arşiv oluşturulmadı.")
    return 0


def cleanup_old_audio(days: int, dry_run: bool = False, now: datetime | None = None) -> tuple[int, int]:
    """Saklama süresini doldurmuş hazır oturumların ses dosyalarını siler (tahta ve yedekler kalır)."""
    cutoff = (now or datetime.now(UTC)) - timedelta(days=days)
    audio_exts = {f".{ext}" for ext in storage.AUDIO_TYPES.values()}
    removed_files = 0
    freed_bytes = 0
    with dbmod.session_factory()() as db:
        rows = db.scalars(
            select(StudySession).where(
                StudySession.status.in_(("ready", "partial")),
                StudySession.updated_at < cutoff,
            )
        ).all()
        for sess in rows:
            sdir = storage.session_dir(sess.id)
            if not sdir.is_dir():
                continue
            for p in sdir.rglob("*"):
                if not p.is_file() or p.suffix.lower() not in audio_exts:
                    continue
                size = p.stat().st_size
                if not dry_run:
                    p.unlink(missing_ok=True)
                removed_files += 1
                freed_bytes += size
    return removed_files, freed_bytes


def cmd_cleanup(args: argparse.Namespace) -> int:
    """Eski ses kayıtlarını `AUDIO_RETENTION_DAYS` kuralına göre temizler (Faz 9.4)."""
    settings = get_settings()
    days = args.days if args.days is not None else settings.audio_retention_days
    if days <= 0:
        _out("AUDIO_RETENTION_DAYS <= 0; otomatik temizlik kapalı.")
        return 0
    files, freed = cleanup_old_audio(days=days, dry_run=args.dry_run)
    prefix = "[deneme] " if args.dry_run else ""
    _out(f"{prefix}{files} ses dosyası temizlendi ({freed} bayt, > {days} gün).")
    return 0


def main(argv: list[str] | None = None) -> int:
    # Windows konsolu ve yönlendirilmiş çıktı cp1254 olabilir; QR blok karakterleri ve Türkçe
    # harfler için UTF-8'e geç.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    p = argparse.ArgumentParser(prog="python -m app.cli", description="Retain sunucu komutları")
    sub = p.add_subparsers(dest="cmd", required=True)
    pair = sub.add_parser("pair", help="yeni cihaz eşleştir")
    pair.add_argument("--name", required=True)
    pair.add_argument("--url", help="QR'a yazılacak sunucu adresi (varsayılan PUBLIC_BASE_URL)")
    pair.add_argument("--png", default="pair.png")
    pair.add_argument("--show-token", action="store_true", help="token'ı düz metin olarak da yaz")
    pair.set_defaults(fn=cmd_pair)
    sub.add_parser("devices", help="cihazları listele").set_defaults(fn=cmd_devices)
    rv = sub.add_parser("revoke", help="cihazı iptal et")
    rv.add_argument("device_id")
    rv.set_defaults(fn=cmd_revoke)
    sub.add_parser("migrate", help="alembic upgrade head").set_defaults(fn=cmd_migrate)
    sub.add_parser("run-jobs", help="bekleyen işleri bir kez çalıştır").set_defaults(fn=cmd_run_jobs)
    bd = sub.add_parser("budget", help="bu ayın tahmini maliyeti ve bütçe durumu")
    bd.add_argument("--month", help="YYYY-MM (varsayılan bu ay)")
    bd.set_defaults(fn=cmd_budget)
    bk = sub.add_parser("backup", help="veritabanı ve depolama dizinini yedekle")
    bk.add_argument("--out", help="yedek klasörü (varsayılan retain-backup-YYYYMMDD-HHMMSS)")
    bk.add_argument("--skip-db", action="store_true", help="pg_dump adımını atla")
    bk.set_defaults(fn=cmd_backup)
    cl = sub.add_parser("cleanup", help="saklama süresi dolan eski ses dosyalarını temizle")
    cl.add_argument("--days", type=int, help="gün sınırı (varsayılan AUDIO_RETENTION_DAYS)")
    cl.add_argument("--dry-run", action="store_true", help="silmeden yalnızca raporla")
    cl.set_defaults(fn=cmd_cleanup)
    args = p.parse_args(argv)
    return int(args.fn(args))


if __name__ == "__main__":
    raise SystemExit(main())
