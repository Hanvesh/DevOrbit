#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_PID=""
cleanup() {
  if [[ -n "$BACKEND_PID" ]]; then
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v cargo >/dev/null; then
  printf '%s\n' 'Cargo is required for the Tauri desktop app. Install Rust with rustup first.' >&2
  exit 1
fi
if curl -fsS --max-time 1 http://127.0.0.1:8765/api/v1/health >/dev/null; then
  printf '%s\n' 'DevOrbit backend already listens on port 8765. Stop the existing DevOrbit process before starting a new integrated session.' >&2
  exit 1
fi
if fuser -s 5173/tcp; then
  printf '%s\n' 'DevOrbit frontend already listens on port 5173. Stop the existing DevOrbit process before starting a new integrated session.' >&2
  exit 1
fi

cd "$ROOT/backend"
if [[ ! -d .venv ]]; then
  python3 -m venv .venv
fi
. .venv/bin/activate
python -m pip install -e ".[dev]"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8765 &
BACKEND_PID=$!

for _ in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:8765/api/v1/health >/dev/null; then
    break
  fi
  sleep 0.5
done
curl -fsS http://127.0.0.1:8765/api/v1/health >/dev/null
GITLAB_STATUS="$(python -c 'import json, urllib.request; print("yes" if json.load(urllib.request.urlopen("http://127.0.0.1:8765/api/v1/integrations/gitlab/health"))["configured"] else "no")')"
printf 'GitLab token configured: %s\n' "$GITLAB_STATUS"

cd "$ROOT/apps/desktop"
npm install
npm run tauri dev
