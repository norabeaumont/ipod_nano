"""Load the trained model and turn a matchup into a win probability.

Reuses the feature-building logic from ml/features.py so the app builds the exact
same 9 features the model was trained on. The model file is produced by
ml/train.py.
"""

from __future__ import annotations

import sys
from pathlib import Path

import joblib
import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
ML_DIR = REPO_ROOT / "ml"
MODEL_PATH = ML_DIR / "model" / "model.joblib"

# Reuse the training-time feature builder (ml/features.py -> ml/typechart.py).
sys.path.insert(0, str(ML_DIR))
from features import feature_vector  # noqa: E402

_model = None


def get_model():
    """Lazily load and cache the trained classifier."""
    global _model
    if _model is None:
        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"Model not found at {MODEL_PATH}. Run `uv run python train.py` in ml/ first."
            )
        _model = joblib.load(MODEL_PATH)
    return _model


def predict_win_prob(a: dict, b: dict) -> float:
    """Symmetric P(A beats B).

    The model was trained on both orderings, but we still average the forward and
    reverse predictions so P(A) + P(B) == 1 exactly regardless of argument order.
    """
    model = get_model()
    x_ab = np.array([feature_vector(a, b)], dtype=float)
    x_ba = np.array([feature_vector(b, a)], dtype=float)
    p_a_wins = model.predict_proba(x_ab)[0, 1]        # P(A wins) seen as A vs B
    p_b_wins = model.predict_proba(x_ba)[0, 1]        # P(B wins) seen as B vs A
    return float((p_a_wins + (1.0 - p_b_wins)) / 2.0)
