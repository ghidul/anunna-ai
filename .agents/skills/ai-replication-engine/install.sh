#!/usr/bin/env bash
# Install the Python engine: virtualenv, dependencies, browser check.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"

PYTHON="${PYTHON:-python3}"
VENV="${VENV:-.venv}"

echo "==> creating virtualenv in $VENV"
"$PYTHON" -m venv "$VENV"
# shellcheck disable=SC1091
source "$VENV/bin/activate"

echo "==> installing python dependencies"
pip install --upgrade pip >/dev/null
pip install -r requirements.txt

CHROMIUM="${CHROMIUM_PATH:-/usr/bin/chromium}"
if [ ! -x "$CHROMIUM" ]; then
  echo "==> chromium not found at $CHROMIUM, installing playwright browser"
  python -m playwright install chromium
fi

mkdir -p output/analysis output/screenshots output/generated_projects output/documents

if [ ! -f .env ]; then
  cp .env.example .env
  echo "==> wrote .env from .env.example (add a provider key to enable real answers)"
fi

cat <<INFO

==> ready

  backend:  $VENV/bin/uvicorn backend.main:app --host 0.0.0.0 --port ${AIRE_BACKEND_PORT:-12001}
  one run:  curl -s -X POST localhost:${AIRE_BACKEND_PORT:-12001}/replicate \\
              -H 'content-type: application/json' -d '{"url":"https://example.com"}'
  outputs:  $HERE/output

INFO
