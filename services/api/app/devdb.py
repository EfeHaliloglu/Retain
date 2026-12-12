"""Docker'sız geliştirme ve test için gömülü PostgreSQL (`pgserver` paketinin ikili dosyaları).

    python -m app.devdb start     # .data/pg altında başlatır, DATABASE_URL'i yazar
    python -m app.devdb stop

Windows'ta PostgreSQL `initdb`, Türkçe bölge ayarında çöküyor (0xC0000409); bu yüzden küme
`--no-locale` ile (C yerel ayarı, UTF-8 kodlama) kurulur. Türkçe sıralama veritabanında
kullanılmadığı için fark etmez. Üretimde Docker'daki resmi PostgreSQL imajı kullanılır.
"""

from __future__ import annotations

import socket
import subprocess
import sys
from pathlib import Path

DEFAULT_DIR = Path(__file__).resolve().parents[1] / ".data" / "pg"


def _bin(name: str) -> str:
    from pgserver._commands import POSTGRES_BIN_PATH  # type: ignore[import-untyped]

    exe = POSTGRES_BIN_PATH / (name + (".exe" if sys.platform == "win32" else ""))
    return str(exe)


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def start(data_dir: Path = DEFAULT_DIR, port: int | None = None, dbname: str = "retain") -> str:
    data_dir.mkdir(parents=True, exist_ok=True)
    if not (data_dir / "PG_VERSION").exists():
        subprocess.run(  # noqa: S603 - sabit, güvenilir ikili
            [
                _bin("initdb"),
                "-D",
                str(data_dir),
                "--auth=trust",
                "--encoding=UTF8",
                "--no-locale",
                "-U",
                "postgres",
            ],
            check=True,
            capture_output=True,
        )
    port_file = data_dir / "retain.port"
    status = subprocess.run([_bin("pg_ctl"), "-D", str(data_dir), "status"], capture_output=True)  # noqa: S603
    if status.returncode != 0:
        port = port or free_port()
        subprocess.run(  # noqa: S603
            [
                _bin("pg_ctl"),
                "-D",
                str(data_dir),
                "-o",
                f"-p {port} -c listen_addresses=127.0.0.1 -c fsync=off",
                "-l",
                str(data_dir / "server.log"),
                "-w",
                "start",
            ],
            check=True,
            # Windows'ta postgres alt süreci boruları devralır; çıktı yakalanırsa çağrı hiç bitmez.
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        port_file.write_text(str(port))
    port = int(port_file.read_text())
    _ensure_db(port, dbname)
    return f"postgresql+psycopg://postgres@127.0.0.1:{port}/{dbname}"


def _ensure_db(port: int, dbname: str) -> None:
    import psycopg
    from psycopg import sql

    with psycopg.connect(f"postgresql://postgres@127.0.0.1:{port}/postgres", autocommit=True) as conn:
        if conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (dbname,)).fetchone() is None:
            conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(dbname)))


def stop(data_dir: Path = DEFAULT_DIR) -> None:
    subprocess.run([_bin("pg_ctl"), "-D", str(data_dir), "-m", "fast", "stop"], capture_output=True)  # noqa: S603


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "start"
    if cmd == "start":
        url = start()
        sys.stdout.write(f"DATABASE_URL={url}\n")
    elif cmd == "stop":
        stop()
    else:
        sys.exit("kullanım: python -m app.devdb start|stop")
