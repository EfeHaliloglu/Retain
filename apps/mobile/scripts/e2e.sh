#!/usr/bin/env bash
# Uçtan uca testler (Faz 4.8, 5): sahte sağlayıcılı sunucu + emülatör + Maestro.
#
# Ön koşul: emülatör açık, geliştirme sürümü kurulu, Metro 8081'de (`npx expo start --dev-client`),
# `adb reverse tcp:8081 tcp:8081` yapılmış. Repo kökünden ya da apps/mobile'dan çalışır:
#   apps/mobile/scripts/e2e.sh [--device emulator-5554] [--down] [akış ...]
# Akışlar `.maestro/*.yaml` (uzantısız ad); verilmezse hepsi. Her akış uygulamayı sıfırlar ve
# kendi eşleştirme koduyla bağlanır.
#
# Eşleştirme kodu ekrana yazılmaz; Maestro'nun hata çıktısı da (kodu içerir) geçici bir klasöre
# gider ve iş bitince silinir. `--down` test sunucusunu verisiyle kaldırır.
set -euo pipefail

DEVICE=emulator-5554
DOWN=0
FLOWS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE="$2"; shift 2 ;;
    --down) DOWN=1; shift ;;
    -*) echo "bilinmeyen seçenek: $1" >&2; exit 2 ;;
    *) FLOWS+=("$1"); shift ;;
  esac
done

# Git Bash'te `pwd -W` yolu `E:/Retain` biçiminde verir: Windows araçları (docker, adb) bunu
# `MSYS_NO_PATHCONV` açıkken de anlar. Linux/macOS'ta düz `pwd`.
ROOT="$(cd "$(dirname "$0")/../../.." && { pwd -W 2>/dev/null || pwd; })"
COMPOSE=(docker compose -f "$ROOT/infra/docker-compose.e2e.yml")
ADB="${ADB:-adb}"
MAESTRO="${MAESTRO:-maestro}"
SAMPLE="$ROOT/samples/fizik1_ders1_sample_4dk.m4a"
BOARD="$ROOT/apps/mobile/.maestro/assets/board.jpg"
if [ ${#FLOWS[@]} -eq 0 ]; then
  for f in "$ROOT"/apps/mobile/.maestro/*.yaml; do FLOWS+=("$(basename "$f" .yaml)"); done
fi
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "1/3 Test sunucusu (8001, sahte sağlayıcılar)"
"${COMPOSE[@]}" up -d --build --quiet-pull 2>&1 | grep -iE "error|fail" || true
for _ in $(seq 1 60); do
  curl -fsS http://localhost:8001/v1/health >/dev/null 2>&1 && break
  timeout 1 tail -f /dev/null || true
done

echo "2/3 Örnek ses ve tahta fotoğrafı emülatöre"
# Geliştirme derlemesi JS'i Metro'dan (localhost:8081) alır; emülatör yeniden açılınca yönlendirme kaybolur.
"$ADB" -s "$DEVICE" reverse tcp:8081 tcp:8081 >/dev/null
MSYS_NO_PATHCONV=1 "$ADB" -s "$DEVICE" push "$SAMPLE" /sdcard/Download/ >/dev/null
MSYS_NO_PATHCONV=1 "$ADB" -s "$DEVICE" push "$BOARD" /sdcard/Pictures/retain-e2e-board.jpg >/dev/null
# Fotoğraf seçicisi yalnızca medya veritabanındaki dosyaları gösterir.
"$ADB" -s "$DEVICE" shell content call --method scan_volume --uri content://media --arg external_primary >/dev/null

pair_token() {
  local out
  out="$(MSYS_NO_PATHCONV=1 "${COMPOSE[@]}" exec -T api python -m app.cli pair --name "e2e-$(date +%s)" \
    --url http://10.0.2.2:8001 --png /tmp/pair.png --show-token 2>&1)"
  MSYS_NO_PATHCONV=1 "${COMPOSE[@]}" exec -T api rm -f /tmp/pair.png
  printf '%s\n' "$out" | sed -n 's/^Token [^:]*: *//p' | tr -d '\r\n'
}

# Ders programı akışı için şu anı kapsayan bir ders saati (gün adı iki dilde).
DAYS_TR=(Pzt Sal Çar Per Cum Cmt Paz)
DAYS_EN=(Mon Tue Wed Thu Fri Sat Sun)
NOW_MIN=$((10#$(date +%H) * 60 + 10#$(date +%M)))
S=$((NOW_MIN > 30 ? NOW_MIN - 30 : 0))
E=$((NOW_MIN + 60 < 1439 ? NOW_MIN + 60 : 1439))
DAY_IDX=$(($(date +%u) - 1))
SLOT_ENV=(-e "DAY_TR=${DAYS_TR[$DAY_IDX]}" -e "DAY_EN=${DAYS_EN[$DAY_IDX]}"
  -e "START=$(printf '%02d:%02d' $((S / 60)) $((S % 60)))"
  -e "END=$(printf '%02d:%02d' $((E / 60)) $((E % 60)))")

echo "3/3 Maestro: ${FLOWS[*]}"
STATUS=0
for flow in "${FLOWS[@]}"; do
  TOKEN="$(pair_token)"
  [ -n "$TOKEN" ] || { echo "eşleştirme kodu alınamadı" >&2; exit 1; }
  echo "--- $flow"
  set +e
  "$MAESTRO" --device "$DEVICE" test --debug-output "$WORK/debug-$flow" -e TOKEN="$TOKEN" "${SLOT_ENV[@]}" \
    "$ROOT/apps/mobile/.maestro/$flow.yaml" 2>&1 | sed "s/$TOKEN/<gizli>/g" | grep -v '^WARNING'
  RC=${PIPESTATUS[0]}
  set -e
  [ "$RC" = 0 ] || STATUS=$RC
done
unset TOKEN

if [ "$DOWN" = 1 ]; then
  "${COMPOSE[@]}" down -v >/dev/null
  echo "Test sunucusu ve verisi kaldırıldı."
fi
exit "$STATUS"
