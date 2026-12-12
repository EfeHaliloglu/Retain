#!/usr/bin/env bash
# OpenAPI şemasından mobil TypeScript tiplerini üretir (README §12.3).
# Windows'ta Git Bash ile de çalışır. Kullanım (repo kökünden): ./scripts/gen-api-types.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_JSON="$ROOT/apps/mobile/src/api/openapi.json"
mkdir -p "$ROOT/apps/mobile/src/api"
(cd "$ROOT/services/api" && LLM_PROVIDER=fake STT_PROVIDER=fake uv run python -c "
import json, sys
from app.main import app
json.dump(app.openapi(), sys.stdout, ensure_ascii=False, indent=2, sort_keys=True)
") > "$OUT_JSON"
(cd "$ROOT/apps/mobile" && npx --yes openapi-typescript@7 src/api/openapi.json -o src/api/schema.d.ts)
rm "$OUT_JSON"
echo "üretildi: apps/mobile/src/api/schema.d.ts"
