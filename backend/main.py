"""FastAPI backend for the Pokemon Battle Predictor.

Endpoints:
  GET  /api/pokemon           -> list of Pokemon for the picker
  POST /api/predict           -> win probability for each of two chosen Pokemon

Also serves the built Next.js site at / when it exists (frontend/out). Run with:
  uv run uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Union

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import db
from predictor import model_info, predict_explained

app = FastAPI(title="Pokemon Battle Predictor")

# During development the Next.js dev server runs on :3000 and calls this API.
# When the frontend is deployed separately (static site on one host, this API on
# another) the browser blocks the call unless that origin is allowed too, so
# extra origins come from ALLOWED_ORIGINS as a comma-separated list, e.g.
#   ALLOWED_ORIGINS=https://norabeaumont.github.io
_LOCAL_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"]
_EXTRA_ORIGINS = [
    o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_LOCAL_ORIGINS + _EXTRA_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictRequest(BaseModel):
    a: Union[int, str]
    b: Union[int, str]


@app.get("/api/pokemon")
def api_pokemon() -> list[dict]:
    return db.list_pokemon()


@app.get("/api/model")
def api_model() -> dict:
    """Static model card: estimator, features, validation protocol, bake-off.

    Matchup-independent, so the UI can show the methodology before any
    prediction has been made.
    """
    return model_info()


@app.post("/api/predict")
def api_predict(req: PredictRequest) -> dict:
    a = db.get_pokemon(req.a)
    b = db.get_pokemon(req.b)
    if a is None:
        raise HTTPException(status_code=404, detail=f"Unknown Pokemon: {req.a}")
    if b is None:
        raise HTTPException(status_code=404, detail=f"Unknown Pokemon: {req.b}")
    if a["id"] == b["id"]:
        raise HTTPException(status_code=400, detail="Pick two different Pokemon")

    detail = predict_explained(a, b)
    p_a = detail["win_probability_a"]
    p_b = 1.0 - p_a
    # 6 decimals, not 4: the UI rounds again for display, and rounding twice
    # inflates lopsided matchups (0.000464 -> 0.0005 -> "0.1%"). At this
    # precision the UI's own rounding is the only one that shows.
    return {
        "a": {"id": a["id"], "name": a["name"], "win_probability": round(p_a, 6)},
        "b": {"id": b["id"], "name": b["name"], "win_probability": round(p_b, 6)},
        "explain": {
            "features": detail["features"],
            "math": detail["math"],
            "model": detail["model"],
        },
    }


# Serve the built frontend at / if present; otherwise expose a small info root.
FRONTEND_OUT = Path(__file__).resolve().parent.parent / "frontend" / "out"
if FRONTEND_OUT.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_OUT), html=True), name="frontend")
else:
    @app.get("/")
    def root() -> dict:
        return {
            "status": "ok",
            "message": "Pokemon Battle Predictor API. Frontend build not found yet.",
            "endpoints": ["/api/pokemon", "/api/predict"],
        }
