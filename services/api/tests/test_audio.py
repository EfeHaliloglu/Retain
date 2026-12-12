"""ffmpeg yardımcıları: kesme planı (saf) ve gerçek ffmpeg ile süre/sessizlik/FLAC dönüşümü."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.audio import ffmpeg
from app.audio.ffmpeg import Silence, plan_cuts

MIN = 60_000


def test_plan_cuts_short_file_is_single_piece() -> None:
    assert plan_cuts(4 * MIN, []) == []
    assert plan_cuts(6 * MIN, []) == []  # 5 dk + son parça kısa kalırdı → tek parça


def test_plan_cuts_prefers_nearest_silence() -> None:
    silences = [Silence(4 * MIN + 10_000, 4 * MIN + 12_000), Silence(5 * MIN + 20_000, 5 * MIN + 21_000)]
    cuts = plan_cuts(12 * MIN, silences)
    assert cuts[0] == 5 * MIN + 20_500  # hedefe (5:00) en yakın sessizliğin ortası
    assert len(cuts) == 1  # kalan 6:39.5 < 6:40 → son parça bölünmez


def test_plan_cuts_without_silence_cuts_at_target() -> None:
    assert plan_cuts(54 * MIN, []) == [k * 5 * MIN for k in range(1, 11)]  # 11 parça, sonuncusu 4 dk
    far = [Silence(2 * MIN, 2 * MIN + 1000)]  # pencere (±45 s) dışında
    assert plan_cuts(11 * MIN, far) == [5 * MIN]


@pytest.fixture(scope="module")
def tone(tmp_path_factory: pytest.TempPathFactory) -> Path:
    try:
        ffmpeg.ffmpeg_bin()
    except Exception:  # pragma: no cover
        pytest.skip("ffmpeg yok")
    dest = tmp_path_factory.mktemp("audio") / "tone.m4a"
    ffmpeg.make_test_tone(dest, [(3, True), (1.5, False), (3, True)])
    return dest


def test_analyze_duration_and_silence(tone: Path) -> None:
    duration, silences = ffmpeg.analyze(tone)
    assert abs(duration - 7500) < 200
    assert len(silences) == 1
    assert abs(silences[0].start_ms - 3000) < 200 and abs(silences[0].end_ms - 4500) < 200


def test_to_flac_slice(tone: Path, tmp_path: Path) -> None:
    dest = tmp_path / "out" / "part.flac"
    ffmpeg.to_flac(tone, dest, start_ms=1000, end_ms=5000)
    assert dest.read_bytes()[:4] == b"fLaC"
    duration, _ = ffmpeg.analyze(dest)
    assert abs(duration - 4000) < 150
    assert not list(dest.parent.glob("*.part.flac"))
