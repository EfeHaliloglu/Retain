#!/usr/bin/env bash
# Faz 4.8 uçtan uca testi: sahte sağlayıcılı sunucu + emülatör + Maestro.
#
# Ön koşul: emülatör açık, geliştirme sürümü kurulu, Metro 8081'de (`npx expo start --dev-client`),
# `adb reverse tcp:8081 tcp:8081` yapılmış. Repo kökünden ya da apps/mobile'dan çalışır:
#   apps/mobile/scripts/e2e.sh [--device emulator-5554] [--down]
#
# Eşleştirme kodu geçici bir klasörde durur, ekrana yazılmaz; Maestro'nun hata çıktısı da (kodu
# içerir) aynı klasöre gider ve iş bitince silinir. `--down` test sunucusunu verisiyle kaldırır.
set -euo pipefail

DEVICE=emulator-5554
DOWN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE="$2"; shift 2 ;;
    --down) DOWN=1; shift ;;
    *) echo "bilinmeyen seçenek: $1" >&2; exit 2 ;;
  esac
done

# Git Bash'te `pwd -W` yolu `E:/Retain` biçiminde verir: Windows araçları (docker, adb) bunu
# `MSYS_NO_PATHCONV` açıkken de anlar. Linux/macOS'ta düz `pwd`.
ROOT="$(cd "$(dirname "$0")/../../.." && { pwd -W 2>/dev/null || pwd; })"
COMPOSE=(docker compose -f "$ROOT/infra/docker-compose.e2e.yml")
ADB="${ADB:-adb}"
MAESTRO="${MAESTRO:-maestro}"
SAMPLE="$ROOT/samples/fizik1_ders1_sample_4dk.m4a"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "1/4 Test sunucusu (8001, sahte sağlayıcılar)"
"${COMPOSE[@]}" up -d --build --quiet-pull 2>&1 | grep -iE "error|fail" || true
for _ in $(seq 1 60); do
  curl -fsS http://localhost:8001/v1/health >/dev/null 2>&1 && break
  timeout 1 tail -f /dev/null || true
done

echo "2/4 Ses dosyası emülatöre"
MSYS_NO_PATHCONV=1 "$ADB" -s "$DEVICE" push "$SAMPLE" /sdcard/Download/ >/dev/null

echo "3/4 Eşleştirme kodu (ekrana yazılmaz)"
OUT="$(MSYS_NO_PATHCONV=1 "${COMPOSE[@]}" exec -T api python -m app.cli pair --name "e2e-$(date +%s)" \
  --url http://10.0.2.2:8001 --png /tmp/pair.png --show-token 2>&1)"
MSYS_NO_PATHCONV=1 "${COMPOSE[@]}" exec -T api rm -f /tmp/pair.png
TOKEN="$(printf '%s\n' "$OUT" | sed -n 's/^Token [^:]*: *//p' | tr -d '\r\n')"
unset OUT
[ -n "$TOKEN" ] || { echo "eşleştirme kodu alınamadı" >&2; exit 1; }

echo "4/4 Maestro"
set +e
"$MAESTRO" --device "$DEVICE" test --debug-output "$WORK/debug" -e TOKEN="$TOKEN" \
  "$ROOT/apps/mobile/.maestro/import-to-cards.yaml" 2>&1 | sed "s/$TOKEN/<gizli>/g" | grep -v '^WARNING'
STATUS=${PIPESTATUS[0]}
set -e

if [ "$DOWN" = 1 ]; then
  "${COMPOSE[@]}" down -v >/dev/null
  echo "Test sunucusu ve verisi kaldırıldı."
fi
exit "$STATUS"
