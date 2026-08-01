"""Load the trained model and turn a matchup into a win probability.

Reuses the feature-building logic from ml/features.py so the app builds the exact
same 9 features the model was trained on. The model file is produced by
ml/train.py.

`predict_explained` additionally returns a full, human-readable breakdown of how
the number was produced (the 9 feature values, the raw model output for each
ordering, the symmetric average, and which model/library was used) so the UI can
show its work.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
import sklearn

REPO_ROOT = Path(__file__).resolve().parent.parent
ML_DIR = REPO_ROOT / "ml"
MODEL_PATH = ML_DIR / "model" / "model.joblib"
METRICS_PATH = ML_DIR / "model" / "metrics.json"

# Reuse the training-time feature builder (ml/features.py -> ml/typechart.py).
sys.path.insert(0, str(ML_DIR))
from features import FEATURE_NAMES, feature_vector  # noqa: E402
from typechart import best_attacker_multiplier  # noqa: E402

# Fixed project facts about the training data (see docs/PLAN.md).
POKEMON_COUNT = 151
TRAINING_PAIRS = 11325
SIMS_PER_PAIR = 1000

# Fallbacks mirroring ml/train.py, used only if metrics.json is missing.
TEST_FRACTION = 0.2
SEED = 20260721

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


def _raw_prob(a: dict, b: dict) -> float:
    """Model's raw P(A wins) for the ordered matchup A vs B."""
    x = np.array([feature_vector(a, b)], dtype=float)
    return float(get_model().predict_proba(x)[0, 1])


def predict_win_prob(a: dict, b: dict) -> float:
    """Symmetric P(A beats B): average the forward and reverse predictions so
    P(A) + P(B) == 1 exactly regardless of argument order."""
    p_a_wins = _raw_prob(a, b)
    p_b_wins = _raw_prob(b, a)
    return (p_a_wins + (1.0 - p_b_wins)) / 2.0


def model_info() -> dict:
    """Static info about the model + library used (for the UI's model card).

    Includes the evaluation protocol and the full candidate bake-off from
    ml/train.py so the UI can document how the estimator was selected rather
    than just naming it.
    """
    metrics = json.loads(METRICS_PATH.read_text()) if METRICS_PATH.exists() else {}
    selected = metrics.get("selected", "model")
    results = metrics.get("results", [])
    acc = None
    for r in results:
        if r.get("model") == selected:
            acc = r.get("accuracy")

    # Split is done at the pair level, then each pair is expanded into both
    # orderings (A vs B and B vs A), so row counts are 2x the pair counts.
    test_fraction = metrics.get("test_fraction", TEST_FRACTION)
    test_pairs = int(TRAINING_PAIRS * test_fraction)
    train_pairs = TRAINING_PAIRS - test_pairs

    return {
        "library": "scikit-learn",
        "library_version": sklearn.__version__,
        "estimator": type(get_model()).__name__,
        "method": "predict_proba",
        "held_out_accuracy": acc,
        "pokemon_count": POKEMON_COUNT,
        "training_pairs": TRAINING_PAIRS,
        "sims_per_pair": SIMS_PER_PAIR,
        "simulated_battles": TRAINING_PAIRS * SIMS_PER_PAIR,
        "n_features": len(FEATURE_NAMES),
        "feature_names": FEATURE_NAMES,
        "evaluation": {
            "scheme": "grouped holdout",
            "group_key": "unordered pair",
            "test_fraction": test_fraction,
            "seed": metrics.get("seed", SEED),
            "train_pairs": train_pairs,
            "test_pairs": test_pairs,
            "train_rows": train_pairs * 2,
            "test_rows": test_pairs * 2,
            "augmentation": "both orderings per pair, label flipped",
            "selection_metric": "log_loss",
            "selected": selected,
        },
        "candidates": results,
    }


def _labeled_features(a: dict, b: dict) -> list[dict]:
    """The 9 model inputs for A vs B, each with the raw values behind it.

    Order and values mirror ml/features.feature_vector exactly.
    """
    stat_labels = [
        ("hp", "HP"),
        ("attack", "Attack"),
        ("defense", "Defense"),
        ("sp_attack", "Sp. Attack"),
        ("sp_defense", "Sp. Defense"),
        ("speed", "Speed"),
    ]
    feats: list[dict] = []
    for key, label in stat_labels:
        feats.append(
            {
                "name": f"{key}_diff",
                "label": f"{label} difference",
                "kind": "stat",
                "a": a[key],
                "b": b[key],
                "value": a[key] - b[key],
            }
        )

    types_a = (a["type_primary"], a["type_secondary"])
    types_b = (b["type_primary"], b["type_secondary"])
    feats.append(
        {
            "name": "type_mult_a_vs_b",
            "label": "Type effectiveness attacking",
            "kind": "type",
            "value": best_attacker_multiplier(types_a, types_b),
        }
    )
    feats.append(
        {
            "name": "type_mult_b_vs_a",
            "label": "Type effectiveness defending",
            "kind": "type",
            "value": best_attacker_multiplier(types_b, types_a),
        }
    )
    feats.append(
        {
            "name": "bst_diff",
            "label": "Total-stats difference",
            "kind": "stat",
            "a": a["bst"],
            "b": b["bst"],
            "value": a["bst"] - b["bst"],
        }
    )
    return feats


def predict_explained(a: dict, b: dict) -> dict:
    """Win probability for A plus a full breakdown of how it was computed."""
    p_a_vs_b = _raw_prob(a, b)  # model's raw P(A wins) seen as A vs B
    p_b_vs_a = _raw_prob(b, a)  # model's raw P(B wins) seen as B vs A
    symmetric = (p_a_vs_b + (1.0 - p_b_vs_a)) / 2.0
    return {
        "win_probability_a": symmetric,
        "features": _labeled_features(a, b),
        "math": {
            "model_raw_a_vs_b": round(p_a_vs_b, 4),
            "model_raw_b_beats_a": round(p_b_vs_a, 4),
            "symmetric_average": round(symmetric, 4),
        },
        "model": model_info(),
    }
