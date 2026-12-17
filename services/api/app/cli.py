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
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path

import segno
from sqlalchemy import select

from app import db as dbmod
from app.auth import hash_token
from app.config import get_settings
from app.ids import new_token, uuid7
from app.models import Device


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
    args = p.parse_args(argv)
    return int(args.fn(args))


if __name__ == "__main__":
    raise SystemExit(main())
