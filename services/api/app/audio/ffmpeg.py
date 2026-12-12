"""ffmpeg yardımcıları (README §4.5): süre ölçme, sessizlik bulma, bölme planı, normalize.

ffmpeg Docker imajında kurulu. Geliştirme makinesinde PATH'te yoksa `imageio-ffmpeg` paketinin
getirdiği ikili kullanılır (yalnızca geliştirme bağımlılığı). `ffprobe` gerekmez: süre ve
sessizlikler ffmpeg'in kendi çıktısından okunur.
"""

from __future__ import annotations

import re
import shutil
import subprocess
from dataclasses import dataclass
from functools import cache
from pathlib import Path

SAMPLE_RATE = 16_000
TARGET_CHUNK_MS = 5 * 60_000
# Bölme noktası hedefin bu kadar öncesinde/sonrasında bir sessizliğe denk gelebilir.
CUT_WINDOW_MS = 45_000
MIN_SILENCE_S = 0.5
SILENCE_DB = -35


class FfmpegError(RuntimeError):
    pass


@cache
def ffmpeg_bin() -> str:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg  # type: ignore[import-untyped]

        return str(imageio_ffmpeg.get_ffmpeg_exe())
    except ImportError as e:  # pragma: no cover - imajda ffmpeg var
        raise FfmpegError("ffmpeg bulunamadı (PATH'te yok, imageio-ffmpeg kurulu değil)") from e


def _run(args: list[str], *, timeout: float = 1800) -> str:
    proc = subprocess.run(  # noqa: S603 - argümanlar listede, kabuk yok
        [ffmpeg_bin(), "-hide_banner", "-nostdin", *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        tail = "\n".join(proc.stderr.strip().splitlines()[-5:])
        raise FfmpegError(f"ffmpeg başarısız ({proc.returncode}): {tail}")
    return proc.stderr


_DURATION = re.compile(r"Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)")
_TIME = re.compile(r"time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)")
_SIL_START = re.compile(r"silence_start:\s*(-?\d+(?:\.\d+)?)")
_SIL_END = re.compile(r"silence_end:\s*(\d+(?:\.\d+)?)")


def _hms_ms(h: str, m: str, s: str) -> int:
    return round((int(h) * 3600 + int(m) * 60 + float(s)) * 1000)


@dataclass(frozen=True)
class Silence:
    start_ms: int
    end_ms: int

    @property
    def mid_ms(self) -> int:
        return (self.start_ms + self.end_ms) // 2


def analyze(path: Path) -> tuple[int, list[Silence]]:
    """Tek geçişte süre ve sessizlikler. ADTS (`.aac`) dosyalarında başlıkta süre olmayabilir;
    o durumda çözülen son zaman damgası kullanılır."""
    err = _run(
        ["-i", str(path), "-af", f"silencedetect=noise={SILENCE_DB}dB:d={MIN_SILENCE_S}", "-f", "null", "-"]
    )
    # Dosyanın tamamı çözüldüğü için son `time=` gerçek süredir; başlıktaki `Duration` ADTS'de
    # bit hızından tahmin edilir ve yanılabilir, yalnızca yedek olarak kullanılır.
    times = _TIME.findall(err)
    m = _DURATION.search(err)
    duration = _hms_ms(*times[-1]) if times else (_hms_ms(*m.groups()) if m else 0)
    silences: list[Silence] = []
    start: float | None = None
    for line in err.splitlines():
        if (s := _SIL_START.search(line)) is not None:
            start = max(0.0, float(s.group(1)))
        elif (e := _SIL_END.search(line)) is not None and start is not None:
            silences.append(Silence(round(start * 1000), round(float(e.group(1)) * 1000)))
            start = None
    return duration, silences


def plan_cuts(
    duration_ms: int,
    silences: list[Silence],
    *,
    target_ms: int = TARGET_CHUNK_MS,
    window_ms: int = CUT_WINDOW_MS,
) -> list[int]:
    """Kesme noktaları (ms). Her ~5 dakikada bir, hedefe en yakın sessizliğin ortasından keser;
    pencerede sessizlik yoksa tam hedeften keser. Son parça çok kısa kalacaksa öncekiyle birleşir."""
    cuts: list[int] = []
    pos = 0
    while duration_ms - pos > target_ms + target_ms // 3:
        target = pos + target_ms
        near = [
            s for s in silences if abs(s.mid_ms - target) <= window_ms and s.mid_ms > pos + target_ms // 2
        ]
        cut = min(near, key=lambda s: abs(s.mid_ms - target)).mid_ms if near else target
        cuts.append(cut)
        pos = cut
    return cuts


def to_flac(src: Path, dest: Path, *, start_ms: int | None = None, end_ms: int | None = None) -> None:
    """16 kHz mono FLAC: Whisper sesi zaten buna indirger, kalite kaybı olmaz, dosya küçülür."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    args: list[str] = []
    if start_ms is not None:
        args += ["-ss", f"{start_ms / 1000:.3f}"]
    args += ["-i", str(src)]
    if end_ms is not None:
        args += ["-t", f"{(end_ms - (start_ms or 0)) / 1000:.3f}"]
    tmp = dest.with_name(dest.name + ".part.flac")
    _run([*args, "-vn", "-ac", "1", "-ar", str(SAMPLE_RATE), "-c:a", "flac", "-y", str(tmp)])
    tmp.replace(dest)


def make_test_tone(dest: Path, pattern: list[tuple[float, bool]]) -> None:
    """Testler için ses üretir: (saniye, ses var mı) dizisi; sessiz kısımlar sessizlik tespitini sınar."""
    parts = []
    for i, (sec, loud) in enumerate(pattern):
        src = f"sine=frequency=440:sample_rate={SAMPLE_RATE}" if loud else f"anullsrc=r={SAMPLE_RATE}:cl=mono"
        parts.append(f"{src}:d={sec}" if loud else f"{src},atrim=0:{sec}")
        parts[-1] += f"[a{i}]"
    concat = "".join(f"[a{i}]" for i in range(len(pattern))) + f"concat=n={len(pattern)}:v=0:a=1[out]"
    _run(
        [
            "-filter_complex",
            ";".join(parts) + ";" + concat,
            "-map",
            "[out]",
            "-ac",
            "1",
            "-c:a",
            "aac",
            "-y",
            str(dest),
        ]
    )
