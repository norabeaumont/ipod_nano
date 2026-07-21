"""Phase 3 (part 2) — train and evaluate the win-probability model.

Builds the training set from the simulated labels, trains and compares two
scikit-learn classifiers, evaluates on a held-out set, and saves the better one.

Design notes (docs/PLAN.md):
  - Each stored pair (id_a < id_b) is expanded into BOTH orderings (A vs B and
    B vs A, with the label flipped) so the model learns the P(A vs B) = 1 -
    P(B vs A) symmetry. Both orderings of a pair always go to the same split, so
    there is no train/test leakage.
  - Model is a binary classifier; predict_proba gives the win probability the UI
    shows. We compare a linear model (LogisticRegression) against gradient-boosted
    trees (HistGradientBoostingClassifier) and keep whichever has the better
    held-out log loss (probability quality matters for a probability app).
  - XGBoost is only worth adopting if it clearly beats these; sklearn's boosted
    trees are the default per the plan.
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from features import (
    FEATURE_NAMES,
    feature_vector,
    label_from_winrate,
    load_labels,
    load_pokemon,
)

MODEL_DIR = Path(__file__).parent / "model"
TEST_FRACTION = 0.2
SEED = 20260721


def build_split():
    """Return (X_train, y_train, X_test, y_test), expanding each pair to both
    orderings after splitting pairs (so no pair spans train and test)."""
    pokemon = load_pokemon()
    labels = load_labels()

    rng = np.random.default_rng(SEED)
    idx = np.arange(len(labels))
    rng.shuffle(idx)
    n_test = int(len(labels) * TEST_FRACTION)
    test_idx = set(idx[:n_test].tolist())

    X_tr, y_tr, X_te, y_te = [], [], [], []
    for i, (id_a, id_b, win_rate_a) in enumerate(labels):
        a, b = pokemon[id_a], pokemon[id_b]
        # Forward (A vs B) and reverse (B vs A) with flipped label.
        forward = (feature_vector(a, b), label_from_winrate(win_rate_a))
        reverse = (feature_vector(b, a), label_from_winrate(1.0 - win_rate_a))
        if i in test_idx:
            for x, y in (forward, reverse):
                X_te.append(x); y_te.append(y)
        else:
            for x, y in (forward, reverse):
                X_tr.append(x); y_tr.append(y)

    return (
        np.array(X_tr), np.array(y_tr),
        np.array(X_te), np.array(y_te),
    )


def evaluate(name, model, X_te, y_te) -> dict:
    proba = model.predict_proba(X_te)[:, 1]
    pred = (proba >= 0.5).astype(int)
    metrics = {
        "model": name,
        "accuracy": round(float(accuracy_score(y_te, pred)), 4),
        "log_loss": round(float(log_loss(y_te, proba)), 4),
        "brier": round(float(brier_score_loss(y_te, proba)), 4),
    }
    return metrics


def main() -> int:
    X_tr, y_tr, X_te, y_te = build_split()
    print(f"Train rows: {len(y_tr)}  Test rows: {len(y_te)}  (both orderings per pair)")

    candidates = {
        "logistic_regression": make_pipeline(
            StandardScaler(), LogisticRegression(max_iter=2000)
        ),
        "hist_gradient_boosting": HistGradientBoostingClassifier(
            random_state=SEED, max_iter=300
        ),
    }

    results = []
    fitted = {}
    for name, model in candidates.items():
        model.fit(X_tr, y_tr)
        fitted[name] = model
        m = evaluate(name, model, X_te, y_te)
        results.append(m)
        print(f"  {name:>24}: acc={m['accuracy']:.4f}  log_loss={m['log_loss']:.4f}  brier={m['brier']:.4f}")

    # Pick the model with the best (lowest) held-out log loss.
    best = min(results, key=lambda m: m["log_loss"])
    best_name = best["model"]
    print(f"\nSelected: {best_name} (lowest held-out log loss)")

    MODEL_DIR.mkdir(exist_ok=True)
    joblib.dump(fitted[best_name], MODEL_DIR / "model.joblib")
    (MODEL_DIR / "feature_names.json").write_text(json.dumps(FEATURE_NAMES, indent=2))
    (MODEL_DIR / "metrics.json").write_text(json.dumps(
        {"selected": best_name, "test_fraction": TEST_FRACTION, "seed": SEED,
         "results": results}, indent=2))
    print(f"Saved model + metadata to {MODEL_DIR.relative_to(Path.cwd())}/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
