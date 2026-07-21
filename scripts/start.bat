@echo off
REM Start the Pokemon Battle Predictor locally (Windows).
REM Starts the FastAPI backend (:8000) and the Next.js dev server (:3000).
REM No Docker. Run scripts\stop.bat to stop both.
cd /d "%~dp0.."

if not exist frontend\node_modules (
  echo Installing frontend dependencies (first run)...
  pushd frontend
  call npm install
  popd
)

echo Starting backend  -> http://localhost:8000
start "pika-backend" cmd /c "cd backend && uv run uvicorn main:app --port 8000"

echo Starting frontend -> http://localhost:3000
start "pika-frontend" cmd /c "cd frontend && npm run dev"

echo.
echo Pokemon Battle Predictor is starting up.
echo   App (use this):  http://localhost:3000
echo   Backend API:     http://localhost:8000
echo Stop with: scripts\stop.bat  (or close the two opened windows)
