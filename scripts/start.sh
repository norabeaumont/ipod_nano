#!/usr/bin/env bash
# Start the Pokemon Battle Predictor locally (Mac and Linux).
# Starts the FastAPI backend (:8000) and the Next.js dev server (:3000).
# No Docker. Run scripts/stop.sh to stop both.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Install frontend dependencies on first run.
if [ ! -d frontend/node_modules ]; then
  echo "Installing frontend dependencies (first run)..."
  (cd frontend && npm install)
fi

echo "Starting backend  -> http://localhost:8000"
( cd backend && uv run uvicorn main:app --port 8000 ) > "$ROOT/scripts/backend.log" 2>&1 &
echo $! > "$ROOT/scripts/backend.pid"

echo "Starting frontend -> http://localhost:3000"
( cd frontend && npm run dev ) > "$ROOT/scripts/frontend.log" 2>&1 &
echo $! > "$ROOT/scripts/frontend.pid"

echo
echo "Pokemon Battle Predictor is starting up."
echo "  App (use this):  http://localhost:3000"
echo "  Backend API:     http://localhost:8000"
echo "Logs: scripts/backend.log, scripts/frontend.log"
echo "Stop with: scripts/stop.sh"
