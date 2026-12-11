#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_PID=""
cleanup() {
  if [[ -n "$BACKEND_PID" ]]; then kill "$BACKEND_PID" 2>/dev/null || true; wait "$BACKEND_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT INT TERM

cd "$ROOT/backend"
if [[ ! -d .venv ]]; then python3 -m venv .venv; fi
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --host 127.0.0.1 --port 8765 &
BACKEND_PID=$!
for _ in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:8765/api/v1/health >/dev/null; then break; fi
  sleep 0.5
done
curl -fsS http://127.0.0.1:8765/api/v1/health >/dev/null
cd "$ROOT/apps/desktop"
npm install
npm run tauri dev
