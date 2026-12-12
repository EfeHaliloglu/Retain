"""Canlı uçtan uca deneme: oturum aç → dosya içe aktar → finalize → durum bekle → paketi kaydet.

Sunucu (Docker) gerçek sağlayıcılarla çalışırken, repo kökünden:
    RETAIN_TOKEN=<pair --show-token çıktısı> uv run --project services/api python scripts/live_run.py \
        samples/fizik1_ders1_sample_4dk.m4a "Fizik 1"
Var olan oturumu yeniden izlemek için: RETAIN_SID=<oturum-id> ... scripts/live_run.py x
Paket `scripts/out/` altına yazılır (git dışı); `scripts/eval_cards.py` ile ölçülür.
Token'ı ekrana yazdırma; deneme bitince cihazı `python -m app.cli revoke` ile iptal et."""

import hashlib
import json
import os
import sys
import time
import uuid

import httpx

BASE = os.environ.get("RETAIN_URL", "http://localhost:8000")
H = {"Authorization": f"Bearer {os.environ['RETAIN_TOKEN']}"}
path = sys.argv[1]
title = sys.argv[2] if len(sys.argv) > 2 else "Fizik 1 - canlı deneme"


def uuid7() -> str:
    ms = int(time.time() * 1000)
    r = uuid.uuid4().int & ((1 << 74) - 1)
    v = (ms << 80) | (0x7 << 76) | ((r >> 62) << 64) | (0b10 << 62) | (r & ((1 << 62) - 1))
    return str(uuid.UUID(int=v))


c = httpx.Client(base_url=BASE, headers=H, timeout=600, transport=httpx.HTTPTransport(retries=3))
sid = os.environ.get("RETAIN_SID") or uuid7()
if os.environ.get("RETAIN_SID"):
    path = None
r = c.put(f"/v1/sessions/{sid}", json={"title": title, "kind": "lecture", "lang": "tr"})
print("session", r.status_code, r.text[:200] if r.status_code >= 400 else "")
if path:
    data = open(path, "rb").read()
    r = c.put(
        f"/v1/sessions/{sid}/import",
        files={"file": (os.path.basename(path), data, "audio/mp4")},
        data={"sha256": hashlib.sha256(data).hexdigest()},
    )
    print("import", r.status_code, r.text[:300] if r.status_code >= 400 else "")
    r = c.post(f"/v1/sessions/{sid}/finalize", json={"expected_segments": 0})
    print("finalize", r.status_code, r.text[:200] if r.status_code >= 400 else "")

t0 = time.time()
last = None
while True:
    st = c.get(f"/v1/sessions/{sid}/status").json()
    key = (st.get("status"), json.dumps(st.get("progress"), sort_keys=True))
    if key != last:
        print(f"{time.time() - t0:6.0f}s", st.get("status"), st.get("progress") or "", st.get("error") or "")
        last = key
    if st.get("status") in ("ready", "partial", "failed"):
        break
    if time.time() - t0 > 3600:
        print("zaman aşımı")
        break
    time.sleep(3)

pkg = c.get(f"/v1/sessions/{sid}").json()
os.makedirs(os.path.join(os.path.dirname(__file__), "out"), exist_ok=True)
out = os.path.join(os.path.dirname(__file__), "out", f"package-{sid}.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump(pkg, f, ensure_ascii=False, indent=1)
s = pkg.get("session", {})
print("\nSONUÇ:", s.get("status"), "| hata:", s.get("error"))
print("istatistik:", json.dumps(s.get("stats"), ensure_ascii=False))
print("segment:", len(pkg.get("segments", [])), "| transkript:", len(pkg.get("transcript", [])),
      "| kart:", len(pkg.get("cards", [])), "| soru:", len(pkg.get("quiz_items", [])),
      "| kavram:", len(pkg.get("concepts", [])))
summ = pkg.get("summary") or {}
print("başlık:", summ.get("title"))
print("tldr:", (summ.get("tldr") or "")[:400])
print("paket:", out)
