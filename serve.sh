#!/usr/bin/env bash
# Start the whole stack: local model (11434), python engine (12001), web app (12000).
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
LOGS="$ROOT/.tmp"
mkdir -p "$LOGS"

up() { curl -sf -o /dev/null --max-time 2 "$1"; }

if ! up http://127.0.0.1:11434/api/version; then
  ( OLLAMA_HOST=127.0.0.1:11434 nohup "$HOME/ollama/bin/ollama" serve > "$LOGS/ollama.log" 2>&1 & )
  sleep 5
fi

if ! up http://127.0.0.1:12001/health; then
  ( cd "$ROOT/.agents/skills/ai-replication-engine" \
    && nohup python3 -m uvicorn backend.main:app --host 0.0.0.0 --port 12001 > "$LOGS/aire-py.log" 2>&1 & )
fi

if ! up http://127.0.0.1:12000/; then
  ( cd "$ROOT" && nohup npx next start -p 12000 > "$LOGS/app-prod.log" 2>&1 & )
fi

sleep 4
echo "model:  $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:11434/api/version)"
echo "engine: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:12001/health)"
echo "app:    $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:12000/)"
