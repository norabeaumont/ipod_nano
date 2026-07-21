# Pokemon Battle Predictor

Pick two Pokemon and get each one's predicted win probability from a model
trained on simulated Gen-1 battles. Local only. No Docker.

## Requirements

- [uv](https://docs.astral.sh/uv/) (Python package manager)
- Node.js 18+ and npm

## Quick start

Mac / Linux:

    scripts/start.sh
    # open http://localhost:3000
    scripts/stop.sh

Windows:

    scripts\start.bat
    :: open http://localhost:3000
    scripts\stop.bat

The start script launches the FastAPI backend on port 8000 and the Next.js dev
server on port 3000. Use the app at http://localhost:3000.

## Manual commands

Backend (FastAPI, serves the API and, if built, the frontend at `/`):

    cd backend
    uv run uvicorn main:app --reload --port 8000

Frontend (Next.js dev server):

    cd frontend
    npm install        # first time only
    npm run dev        # http://localhost:3000

Single-server mode (backend serves the built site at http://localhost:8000):

    cd frontend && npm run build      # outputs frontend/out
    cd ../backend && uv run uvicorn main:app --port 8000

## Rebuilding the model (optional)

The trained model is committed under `ml/model/`. To regenerate the whole
pipeline from scratch:

    cd ml
    uv run python collect.py      # download Gen-1 data from PokeAPI
    uv run python simulate.py     # simulate battles -> training labels
    uv run python train.py        # train + evaluate + save the model
    uv run python build_db.py     # build the app's SQLite lookup table

## Project structure

    frontend/   Next.js app - picker, battle ring, prediction display
    backend/    FastAPI app - /api endpoints, serves the built frontend
    ml/         data collection, battle simulation, model training
    scripts/    start/stop scripts (Mac, Linux, Windows)
    docs/       PLAN.md - decisions, simulation assumptions, model metrics

## Notes

- The model predicts from simulated battles, not real competitive data. It is
  for fun, not accuracy. See `docs/PLAN.md` for how battles are simulated and the
  held-out accuracy (~0.95).
- The Google Sheets feature-review export (`ml/sheets_export.py`) is optional and
  not needed to run the app. Copy `.env.example` to `.env` and set
  `GOOGLE_SHEETS_CREDENTIALS_PATH` (a service-account key stored OUTSIDE the repo)
  and `GOOGLE_SHEET_ID`, then run `uv run python sheets_export.py` in `ml/`. It
  halts cleanly if the key is missing or located inside the repo.
