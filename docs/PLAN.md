# PLAN — Pokemon Battle Predictor

Working plan and source of truth for build decisions. Read this before starting
any work in the repo. Update it as decisions change.

## Goal

Web app: the user picks two Pokemon and gets a predicted win probability for
each, from an ML model trained on simulated battle outcomes. No accounts, no
live move-by-move battle. Next.js frontend, FastAPI backend (also serves the
built frontend at `/`), scikit-learn model.

Originally local-only. **Publicly deployed since 2026-08-03** as two services
(see Deployment); local development is unchanged and remains the primary
workflow.

## Locked decisions

- **Roster scope:** Generation 1 only — the 151 Pokemon (National Dex #1–151).
  This gives 151 choose 2 = 11,325 unique ordered-agnostic pairs to simulate.
  Chosen for fast iteration; expandable to later generations without rework.
  **Superseded on the `gen2` branch** — see Branches below.
- **Simulation fidelity:** simple + fast. Damage is a function of stats and type
  effectiveness with the random variance real battles have (crit + damage roll).
  No abilities, no status conditions, no per-move selection modeled.
- **Google Sheets:** service account not set up yet. The collection step must
  detect a missing `GOOGLE_SHEETS_CREDENTIALS_PATH` (or unreadable key) and stop
  with a clear message, without blocking local development of later stages.
- **Model:** scikit-learn binary classifier by default. XGBoost only if it
  meaningfully beats sklearn on the held-out set (documented below if adopted).
- **Testing:** manual only for MVP.
- **Packaging:** no Docker. Backend in a `uv`-managed venv; frontend `npm run dev`.

## Branches

- **`main`** — trunk. Currently the completed Gen-1 app.
- **`gen1`** — marker pinned to the finished Gen-1 build, so that exact version
  stays checkout-able after later work moves on. Do not advance it.
- **`gen2`** — Gen-2 development (roster to 251 species → 31,375 pairs).

When extending the roster, note that the frontend reads every count from
`GET /api/model` (`training_pairs`, `pokemon_count`, `sims_per_pair`). Do not
hardcode roster numbers into the UI copy — a literal `11,325` on a Gen-2 page
would silently report Gen-1 figures. `POKEMON_COUNT` and `TRAINING_PAIRS` in
`backend/predictor.py` are the constants to update.

## Data pipeline

### 1. Collect (`/ml`)
Pull each of the 151 Gen-1 Pokemon from PokeAPI (pokeapi.co, no auth):
base stats (HP, Attack, Defense, Sp.Atk, Sp.Def, Speed), primary and secondary
type, abilities, height, weight, generation. Cache raw responses locally to
avoid re-hitting the API on every run.

### 2. Store for review
Write the collected data to a Google Sheet as a flat table (one row per Pokemon,
one column per feature) via the Google Sheets API, using the service account key
at the **out-of-repo path** in `GOOGLE_SHEETS_CREDENTIALS_PATH` (see Security).
If the env var is unset or the key is missing/unreadable, flag it clearly and
stop. This sheet is for human feature review only — it is not the app's runtime
data store.

Implemented in `ml/sheets_export.py` (optional; not needed to run the app). It
reads `GOOGLE_SHEETS_CREDENTIALS_PATH` and `GOOGLE_SHEET_ID` from the repo-root
`.env` (see `.env.example`), refuses a key located inside the repo, and halts
cleanly with a message if anything required is missing. Run with
`uv run python sheets_export.py` in `ml/`.

### 3. Generate training labels (battle simulation)
No real battle-outcome dataset exists, so simulate it. For every unique Gen-1
pair, run a simplified damage-formula battle N times and record Pokemon A's win
rate. That win rate (and its complement for B) is the training label.

**Simulation assumptions (defaults — adjust here if changed):**
- **N (simulations per pair):** 1000.
- **Damage formula:** simplified Gen damage formula with Level fixed at **L=50**:
  `dmg = ((2·L/5 + 2)·P·atk/def)/50 + 2`, then multiplied by type × crit ×
  roll, floored to an integer, with a **minimum of 1 damage per hit** — this floor
  applies even to a 0× type immunity (see Accepted simplifications below).
  `atk`/`def` are the attacker's offensive stat and the defender's matching
  defensive stat.
- **Base power (P):** **60** (fixed; stands in for a generic mid-tier move).
- **Physical vs special split:** each attacker uses whichever of
  (Attack vs defender Defense) or (Sp.Atk vs defender Sp.Def) yields more damage.
- **Type effectiveness:** standard type chart, product of both defender types
  (0×, 0.25×, 0.5×, 1×, 2×, 4×). A **dual-type attacker uses its most effective
  type** (the max multiplier across its types) against the defender — this stands
  in for a player choosing their best-matching move. Applied per attack direction
  independently.
- **Turn order:** faster Speed attacks first each round; ties broken randomly.
- **Crit:** probability 1/24 (~4.17%) per hit, dealing 1.5× damage.
- **Damage roll:** uniform random multiplier in [0.85, 1.00] per hit.
- **HP pool:** base HP stat × **HP_SCALE = 3** (keeps typical battles to ~6–9
  hits, well under the turn cap).
- **Win condition:** first to reduce the opponent to 0 HP wins.
- **Turn cap + tie-break:** hard cap of **100 turns**. If neither faints by then,
  the Pokemon with the **higher remaining HP percentage** wins; an exact tie is
  scored as **0.5** to each (split, not excluded), so every pair yields a label.
  The min-1-damage floor plus this cap guarantee every simulation terminates.
- **Not modeled:** abilities, held items, status conditions (burn/paralysis/etc),
  move selection/PP, switching, multi-turn moves, weather, stat stages.

**Implementation & expected runtime:** the simulation is **numpy-vectorized over
the N=1000 axis** — each pair runs its 1000 battles as parallel arrays (HP as a
length-1000 vector) stepped turn-by-turn until all resolve or hit the cap, rather
than a per-battle Python loop. Rough cost: ~11,325 pairs × ~15 turn-steps ×
vectorized 1000-wide ops, i.e. tens of millions of cheap array ops. Expected
runtime is **seconds to a couple of minutes** on a laptop; the actual timing is
recorded here after Phase 2 runs. — **Actual: 4.9s** for all 11,325 pairs ×
1000 sims (numpy-vectorized over the N axis, per-pair Python loop).

**Observed label distribution (2026-07-21 run, seed 20260721):** ~93% of pairs
are decisive (win rate >0.95 or <0.05); ~840 are graded in between; mean win rate
for the lower-id side is ~0.40 (expected — Gen-1's strongest Pokemon cluster at
high dex numbers). The high decisiveness is a faithful consequence of the
low-variance model (crit + narrow damage roll only, no items/status/switching)
averaged over 1000 sims. Accepted for the MVP; if more graded probabilities are
wanted later, reduce sims-per-pair, widen the damage roll, or lower HP_SCALE.

**Accepted simplifications & expected model properties** (documented on purpose —
not bugs, do not "fix" later):
- **Min-1-damage overrides true immunities.** A real 0× type immunity (e.g.
  Normal attacking Ghost) still chips 1 damage per hit in the simulation instead
  of dealing nothing. This is an accepted simplification — it guarantees
  termination and keeps the damage step branch-free — and it slightly understates
  the real-game advantage of an immunity. Because dual-type attackers pick their
  most effective type, genuine 0× cases only occur for mono-type attackers whose
  sole type is immune against the defender.
- **"Best type" systematically favors dual-type Pokemon.** Because a dual-type
  attacker always uses the better of its two type multipliers, dual-types get a
  structural edge over mono-types in the labels — and the trained model will
  reflect that. This is an intended, expected property (it approximates a
  competent player picking their best move), confirmed by the user. Do not
  mistake it for an error when reviewing feature importances or results later.

### 4. Feature engineering
Model input is built from the *pair*, not raw single-Pokemon values:
- Per-stat differences A − B for all six base stats (6 features).
- Type-effectiveness multiplier of A attacking B, and of B attacking A
  (2 features).
- Base-stat-total (BST) difference A − B (1 feature).

**Final feature list (9 features):**
`hp_diff, atk_diff, def_diff, spatk_diff, spdef_diff, speed_diff,
type_mult_a_vs_b, type_mult_b_vs_a, bst_diff`.

Label: 1 if A won the majority of simulated battles, with the simulated win rate
also retained so the model can be trained/evaluated as probability if useful.

## Model

- **Type:** binary classifier predicting P(A beats B); `predict_proba` gives the
  win probability shown in the UI. B's probability is 1 − P(A).
- **Chosen model:** scikit-learn `HistGradientBoostingClassifier` (gradient-boosted
  trees), selected over `LogisticRegression` by held-out log loss. XGBoost not
  needed — sklearn's boosted trees clearly beat the linear baseline.
- **Split:** train/held-out split of the pair dataset; no pair leakage.
- **Symmetry:** enforce/verify P(A vs B) ≈ 1 − P(B vs A) either by training on
  both orderings or averaging both directions at inference.
- **Persistence:** trained model serialized to disk in `/ml` (or `/backend`);
  the feature table written to SQLite for the app to query.
- **Accuracy (held-out 20%, seed 20260721, both orderings per pair):**
  - `HistGradientBoostingClassifier` (**selected**): accuracy **0.9483**,
    log loss **0.1162**, Brier **0.0358**.
  - `LogisticRegression` (baseline): accuracy 0.9117, log loss 0.2272,
    Brier 0.0666.
  - Train/test rows: 18,120 / 4,530 (each of the 11,325 pairs expanded to both
    orderings; both orderings of a pair kept in the same split — no leakage).
  - Artifacts: `ml/model/model.joblib`, `ml/model/feature_names.json`,
    `ml/model/metrics.json`.
  - **Caveat (stated in the UI too):** these are single-holdout numbers, not
    cross-validated — one draw from the distribution over splits. Quantifying
    the spread would mean repeating the split under several seeds or moving to
    k-fold. Not done; the figures are point estimates.
  - **Baseline detail:** `LogisticRegression` is fitted inside a
    `make_pipeline(StandardScaler(), ...)`, so the linear baseline *is* trained
    on standardised features. `HistGradientBoostingClassifier` needs no scaling
    and is fitted on the raw vector.
  - **The split is hand-rolled**, not `sklearn.model_selection.GroupShuffleSplit`:
    `build_split()` shuffles pair indices with `np.random.default_rng(SEED)` and
    slices the first `TEST_FRACTION`. It is a grouped holdout in behaviour —
    grouping on the unordered pair — but do not describe it by that class name,
    because that class is not used anywhere in the shipped code.

## Exploratory Colab notebook — a separate implementation, different numbers

A Colab notebook was built alongside this repo covering the same pipeline. It is
**not** the shipped model and its metrics do not match. Do not quote its figures
on the site or in write-ups, and do not "reconcile" the two by editing one to
match the other — they are different runs.

| | Notebook | Shipped (`ml/`) |
|---|---|---|
| Seed | `42` | `20260721` |
| Split | `GroupShuffleSplit(groups=pair_id)` | manual pair shuffle in `build_split()` |
| LR scaling | none | `StandardScaler` in a `Pipeline` |
| HGB | default `max_iter` | `max_iter=300` |
| Simulator | pure-Python loop | numpy-vectorised over the N axis |
| LR log loss | 0.2194 | 0.2272 |
| HGB log loss | 0.1263 | **0.1162** |
| Alakazam vs Machamp | Alakazam 15.3% | Alakazam 96.4% |

That last row is close to inverted. Different RNG streams and a different
simulator produce different labels, hence different models. Both are internally
consistent; neither is wrong. **The website describes the shipped pipeline only.**

The notebook export (`docs/*.pdf`) is deliberately **not committed** — see
Security below.

## Runtime data store

SQLite, local file, created automatically on first run. Holds the trained-on
Pokemon feature table so the backend can look up two chosen Pokemon and build the
9-feature vector at prediction time. Not a live mirror of the Google Sheet.
The SQLite file is gitignored.

## Application

- **Backend (`/backend`):** FastAPI. Loads the trained model at startup and
  serves the built static Next.js site at `/`. Endpoints:
  - `GET /api/pokemon` — roster for the picker.
  - `POST /api/predict` — two Pokemon ids/names → each one's win probability,
    plus an `explain` block (the 9 feature values, the raw output for each
    ordering, the symmetric average, and the model card).
  - `GET /api/model` — the model card on its own: estimator, feature names,
    evaluation protocol, and the full candidate bake-off read from
    `ml/model/metrics.json`. Matchup-independent, so the UI can show the
    methodology before any prediction has been run. Every figure the UI
    displays comes from here — nothing is hardcoded in the frontend, so
    retraining updates the page.
- **Frontend (`/frontend`):** Next.js. Two-Pokemon picker, a "ring" with
  fighting visuals, and a win-probability display. No accounts, no battle
  animation beyond the ring framing. Below the result, a **"See Methodology"**
  disclosure reveals two panels: the per-matchup inference trace (engineered
  feature vector and the forward/reverse passes) and the static validation and
  model-selection write-up. Collapsed by default so the landing view stays on
  the matchup. Theme is two colours — dusty blue `#56789B` and steel grey
  `#7E868F` — on a neutral dark ground; Pokemon type badges keep their
  canonical hues as data rather than theme. Copy is UK English.
- **Scripts (`/scripts`):** start/stop scripts for Mac, PC, Linux — activate the
  venv + start FastAPI, and start the Next.js dev server. No Docker.

## Deployment — full-stack hosting on Render + GitHub Pages

**Live as of 2026-08-03:**

| Piece | URL | Notes |
|---|---|---|
| Frontend | https://norabeaumont.github.io/projetpika/ | static, always on |
| API | https://projetpika-api.onrender.com | free tier, sleeps when idle |

### Why two services

GitHub Pages serves static files only — it cannot run Python. The app needs a
live FastAPI process, so it splits:

- **API** — FastAPI on Render, configured by `render.yaml`. Native Python
  runtime, no Docker (consistent with the packaging decision above).
- **Frontend** — static export published to Pages by
  `.github/workflows/deploy-frontend.yml`.

The alternative (one service, FastAPI serving the built frontend at `/`) still
works locally and is not removed. It was rejected for hosting because free
Python hosts ship no Node, so `frontend/out` would have to be committed — and
build output does not belong in git.

### The three settings

| Setting | Where it lives | What breaks without it |
|---|---|---|
| `API_URL` | GitHub -> Settings -> Secrets and variables -> Actions -> **Variables** (not Secrets) | The workflow fails deliberately. Without the guard the page would call same-origin `/api`, which does not exist on Pages. |
| `ALLOWED_ORIGINS` | Render -> service -> Environment | Page loads perfectly, every API call fails. See the diagnosis section — this is the confusing one. |
| `BASE_PATH` | set automatically by the workflow | Assets 404. A Pages project site serves from `/<repo>/`, not the domain root. |

`API_URL` must be a **repository variable**, not a secret and not an
environment variable: the build job declares no `environment:`, so an
environment-scoped value is invisible to it, and `vars.*` and `secrets.*` are
different namespaces. It is not sensitive — it is compiled into the JS bundle
and visible in page source.

`out/.nojekyll` is created during the build. Without it Pages strips the
`_next/` folder and the site loads unstyled.

### Deployment order (the API must exist first)

1. Render -> New -> Blueprint -> this repo. Render reads `render.yaml`. Note the
   URL it assigns.
2. Verify the API before touching the frontend:
   `curl https://<api>/api/pokemon` should return 151 Pokemon. Allow ~40s on a
   cold instance.
3. GitHub -> Settings -> Secrets and variables -> Actions -> Variables ->
   `API_URL` = the Render URL, **no trailing slash** (the code builds
   `${API_BASE}/api/...`, so a slash yields `//api/...`).
4. Settings -> Pages -> Source -> **GitHub Actions**. One-time.
5. Actions -> "Deploy frontend to GitHub Pages" -> Run workflow. With zero runs
   the button is hidden: open the workflow from the left sidebar first, or go
   straight to
   `github.com/norabeaumont/projetpika/actions/workflows/deploy-frontend.yml`.
6. Render -> Environment -> `ALLOWED_ORIGINS` = `https://norabeaumont.github.io`
   — origin only, no path, no trailing slash. Render redeploys itself.

### Build failures hit during the first deploy, and why

Both were real and are worth not repeating.

**1. `pip install .` — "Multiple top-level modules discovered in a flat-layout".**
`backend/pyproject.toml` declares no `[build-system]`, so pip fell back to
setuptools auto-discovery, found `main.py`, `db.py` and `predictor.py` side by
side, and refused to guess which was the package. The real error was conceptual:
the backend is an *application*, not a library. It is run, never installed. The
build command installs dependencies only:

    pip install -r requirements.txt

**2. Python version.** Render's default is now 3.14, which numpy and
scikit-learn may not have prebuilt wheels for. `backend/.python-version` pins
`3.13`. A `.python-version` file is preferred over the `PYTHON_VERSION`
environment variable because the variable demands a fully qualified version
(`3.13.5`), which can land on a patch release lacking wheels; the file tracks
the latest 3.13 patch automatically.

### requirements.txt is generated — do not hand-edit

`backend/requirements.txt` is exported from `uv.lock`, so deployed versions match
the lockfile exactly. Regenerate after any dependency change:

    cd backend
    uv export --frozen --no-hashes --no-dev --no-emit-project -o requirements.txt

This matters most for **scikit-learn**. `pyproject.toml` says `>=1.9.0`, which
would let Render install something newer — and `ml/model/model.joblib` must be
unpickled by the version that wrote it (1.9.0). The lockfile export pins it.

### Diagnosing "Failed to fetch"

The browser reports every blocked cross-origin call as `TypeError: Failed to
fetch`, with no detail. Do not debug this from the browser — check the headers
directly:

    curl -s -D - https://projetpika-api.onrender.com/api/pokemon \
      -H "Origin: https://norabeaumont.github.io" | grep -i access-control

- `access-control-allow-origin: https://norabeaumont.github.io` -> CORS is fine,
  look elsewhere.
- No `access-control-allow-origin` header (often with HTTP 400) -> the origin is
  not in the allow list. Fix `ALLOWED_ORIGINS`.
- Works with no `Origin` header but fails with one -> the API is healthy and
  this is definitively CORS.

Two non-CORS causes of the same message:

- **Stale page.** The error banner is set once in React state and never retries,
  so a tab opened while the API was down keeps showing the error forever. Hard
  reload (Cmd+Shift+R) or a private window.
- **Cold start.** While a sleeping free instance wakes, Render's router answers
  without CORS headers, so the browser reports "Failed to fetch" rather than
  waiting. A reload a few seconds later succeeds.

### Known rough edge

A visitor arriving at a cold instance can see "failed to fetch" instead of a
loading state, and gets a working site on refresh. The fix, if wanted, is a retry
with a short backoff around the initial fetch so the page waits out the wake-up.
Not implemented.

### Local development is untouched

All three settings are opt-in and default to the previous behaviour:
`ALLOWED_ORIGINS` appends to the localhost CORS defaults, `NEXT_PUBLIC_API_URL`
falls back to the port-based heuristic, `BASE_PATH` defaults to empty. With no
environment variables set, `scripts/start.sh` and single-server mode work exactly
as before. **Never replace one of these fallbacks with a hard requirement.**

### Verifying a deploy end to end

    # API alive, and the model unpickled correctly
    curl -s https://projetpika-api.onrender.com/api/pokemon | head -c 120
    curl -s -X POST https://projetpika-api.onrender.com/api/predict \
      -H "Content-Type: application/json" -d '{"a":"alakazam","b":"machamp"}'
    # expect alakazam 0.9643 - matches local, proving the pickle loaded

    # CORS
    curl -s -D - -o /dev/null -X OPTIONS \
      https://projetpika-api.onrender.com/api/predict \
      -H "Origin: https://norabeaumont.github.io" \
      -H "Access-Control-Request-Method: POST" | grep -i access-control

    # Frontend serving, and the right API baked in
    curl -s -o /dev/null -w "%{http_code}\n" https://norabeaumont.github.io/projetpika/

A green tick in Render only means the build succeeded. It does not mean the
model loaded or that CORS is right — check the endpoints.

### Redeploying

- **API**: pushing to `main` redeploys automatically. `render.yaml` changes need
  Manual sync from the Blueprint page.
- **Frontend**: the workflow runs on pushes to `main` touching `frontend/**`, or
  manually via Run workflow.

**Related repo:** `pokebattle` is a backend-free static build of the same
frontend, with all 11,325 pair predictions precomputed to JSON. This repo is the
full-stack app; that one is a snapshot. Retraining here does not change that site
until its JSON files are regenerated.

## Build order

0. Write this plan (done — refine as decisions land). Add `.gitignore` (`.env`,
   `*.db`, credential patterns) **before any other work** — see Security.
1. Data collection from PokeAPI + Google Sheet export (halts if no creds; key
   read from the out-of-repo path in `GOOGLE_SHEETS_CREDENTIALS_PATH`).
2. Battle simulation → labels for all 11,325 Gen-1 pairs.
3. Feature engineering + model training + held-out evaluation; persist model +
   SQLite. Record accuracy above.
4. FastAPI backend: predict endpoint + serve built frontend.
5. Next.js frontend: picker + ring + prediction display.
6. Start/stop scripts + minimal README with exact startup commands.

## Security — Google service account key

This repo is **public**, so key hygiene is a hard requirement, not a nicety.

- **Key location:** the service account JSON key lives **outside the repo**
  (e.g. `~/secrets/`), never inside the working tree. `.env` stores only the
  *path* to it via `GOOGLE_SHEETS_CREDENTIALS_PATH`.
- **.gitignore first:** before any other work (before Phase 1), add a
  `.gitignore` covering `.env`, `*.db`, and credential file patterns
  (`*.json` credential keys, `*credential*`, `*service-account*`, `secrets/`).
- **Notebook exports are not secrets, but they leak the Sheet ID.** A Colab
  PDF/HTML export embeds the `SHEET_ID` literal from the notebook source. That
  sheet is readable without auth, so publishing the ID in a public repo makes
  its contents world-readable. `docs/*.pdf` is gitignored for this reason; keep
  notebook exports local. (A PDF was committed once on 2026-08-01 and removed by
  rewriting the two commits involved — it was never pushed, so the ID was never
  actually exposed.)
- **Least privilege:** the service account has **edit access to the single
  target Google Sheet only** — not broad Drive or Sheets API scope.
- **Pre-first-commit check:** confirm no key was ever staged with
  ```
  git log --all --full-history -- "*.json" | grep -i credential
  ```
  If anything shows up, **stop and flag it** — do not proceed until resolved.
- **Leak response:** treat any accidental commit of the key as **immediately
  compromised** — flag it so it can be revoked/rotated; do not "fix" it by
  merely deleting the file in a later commit (git history still exposes it).

## Conventions

- Manual testing only for MVP.
- Commit after each working increment.
- Never commit `.env`, the Google service account key, or the SQLite file
  (enforced by `.gitignore`; see Security above).
- Keep it simple; no speculative features. No emojis.
- On failure, find the root cause with evidence before fixing.
