"""Anybody ve Literata değişken fontlarından statik kesitler üretir (README §7.4, Faz 3.3).

React Native, Android'de değişken font eksenlerini güvenilir desteklemediği için her kesit ayrı
dosyadır ve `fontFamily` adıyla seçilir (`src/design/type.ts`).

Kullanım (apps/mobile içinden):
    uv run --with fonttools python scripts/make-fonts.py

Kaynak dosyalar Google Fonts reposundan (OFL) `.font-src/` altına indirilir (git dışı);
çıktılar `assets/fonts/` altına yazılır ve repoya girer. Türkçe glif kontrolü de burada yapılır:
eksik glif varsa betik hata verir (o durumda README: Anybody yerine Bricolage Grotesque).
"""

from __future__ import annotations

import sys
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / ".font-src"
OUT = ROOT / "assets" / "fonts"
BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl"

SOURCES = {
    "Anybody": f"{BASE}/anybody/Anybody%5Bwdth,wght%5D.ttf",
    "Literata": f"{BASE}/literata/Literata%5Bopsz,wght%5D.ttf",
    "Literata-Italic": f"{BASE}/literata/Literata-Italic%5Bopsz,wght%5D.ttf",
}

# Literata'nın optik boyutu: gövde metni (17 dp) ve kart ön yüzü (24 dp) aynı dosyayı kullanır;
# 14, ikisinin arasında okuma boyutu için çizilmiş biçimi verir.
LITERATA_OPSZ = 14

# (çıktı adı, kaynak, eksen değerleri). Ad, `fontFamily` olarak kullanılır.
INSTANCES: list[tuple[str, str, dict[str, float]]] = [
    *(
        (f"Anybody-W{w}-{wt}", "Anybody", {"wdth": w, "wght": wt})
        for w in (75, 100, 130)
        for wt in (400, 600, 800)
    ),
    ("Literata-400", "Literata", {"opsz": LITERATA_OPSZ, "wght": 400}),
    ("Literata-600", "Literata", {"opsz": LITERATA_OPSZ, "wght": 600}),
    ("Literata-400-Italic", "Literata-Italic", {"opsz": LITERATA_OPSZ, "wght": 400}),
]

LICENSES = {
    "Anybody-OFL.txt": f"{BASE}/anybody/OFL.txt",
    "Literata-OFL.txt": f"{BASE}/literata/OFL.txt",
}

TURKISH = "ĞğŞşİıÇçÖöÜü"
SAMPLE = "ĞğŞşİıÇçÖöÜü — Işığın İzmir'deki ağır gölgesi 0123456789"


def fetch(name: str) -> Path:
    SRC.mkdir(exist_ok=True)
    path = SRC / f"{name}.ttf"
    if not path.exists():
        print(f"indiriliyor: {name}")
        with urllib.request.urlopen(SOURCES[name], timeout=60) as r:  # noqa: S310 (sabit https)
            path.write_bytes(r.read())
    return path


def missing_glyphs(font: TTFont, text: str) -> list[str]:
    cmap = font.getBestCmap()
    return [ch for ch in dict.fromkeys(text) if not ch.isspace() and ord(ch) not in cmap]


def rename(font: TTFont, family: str) -> None:
    """Her kesit kendi ailesi: Android `fontFamily` adını dosya adından alır, ama ad tablosu da
    tutarlı olsun (ağırlık/italik eşlemesi karışmasın)."""
    name = font["name"]
    for rec in list(name.names):
        if rec.nameID in (1, 4, 6, 16, 17, 25):
            name.removeNames(nameID=rec.nameID)
    name.setName(family, 1, 3, 1, 0x409)
    name.setName("Regular", 2, 3, 1, 0x409)
    name.setName(family, 4, 3, 1, 0x409)
    name.setName(family, 6, 3, 1, 0x409)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    problems: list[str] = []
    for out_name, src, axes in INSTANCES:
        var = TTFont(fetch(src))
        supported = {a.axisTag: (a.minValue, a.maxValue) for a in var["fvar"].axes}
        for tag, v in axes.items():
            lo, hi = supported[tag]
            if not lo <= v <= hi:
                problems.append(f"{out_name}: {tag}={v} aralık dışı ({lo}–{hi})")
        static = instantiateVariableFont(var, axes, updateFontNames=False)
        rename(static, out_name)
        if miss := missing_glyphs(static, SAMPLE + TURKISH):
            problems.append(f"{out_name}: eksik glif {''.join(miss)}")
        target = OUT / f"{out_name}.ttf"
        static.save(target)
        print(f"{target.relative_to(ROOT)}  {target.stat().st_size // 1024} KB")
    for out_name, url in LICENSES.items():  # OFL: lisans fontla birlikte dağıtılır
        with urllib.request.urlopen(url, timeout=60) as r:  # noqa: S310 (sabit https)
            (OUT / out_name).write_bytes(r.read())
    if problems:
        print("\nSORUN:\n" + "\n".join(problems), file=sys.stderr)
        return 1
    print(f"\n{len(INSTANCES)} kesit ve lisanslar hazır; Türkçe glifler tam.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
