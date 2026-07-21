#!/usr/bin/env bash
# Stop the Pokemon Battle Predictor (Mac and Linux).
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

stop_pid() {
  local file="$1" name="$2"
  if [ -f "$file" ]; then
    local pid
    pid="$(cat "$file")"
    if kill "$pid" 2>/dev/null; then
      echo "Stopped $name (pid $pid)"
    fi
    rm -f "$file"
  fi
}

stop_pid "$ROOT/scripts/backend.pid" backend
stop_pid "$ROOT/scripts/frontend.pid" frontend

# Fallbacks in case child processes outlived their parent.
pkill -f "uvicorn main:app --port 8000" 2>/dev/null || true
pkill -f "next dev" 2>/dev/null || true

echo "Stopped."
