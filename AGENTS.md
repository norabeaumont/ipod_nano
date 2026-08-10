# Pokemon Battle Predictor

## Scope
A website where the user picks two Pokemon and gets a predicted win probability
for each, based on a machine learning model trained on their stats and types.
No user accounts, no move-by-move battle simulation in the live app — just prompt user to select two Pokemon, put them in a ring with fighting visuals, get a prediction.

Runs locally via a Python venv for the backend and the Next.js dev server for
the frontend (no Docker). **Also deployed publicly** since 2026-08-03 as two
services — see Deployment below. Local development remains the primary workflow
and must never require deployment settings to be present.

## Project structure
```
/frontend     # Next.js app - Pokemon picker + prediction display
/backend      # FastAPI app, serves API + static frontend build at /, loads trained model
/ml           # data collection, feature engineering, battle simulation, model training
/scripts      # start/stop scripts (Mac, PC, Linux)
/docs         # planning docs - read docs/PLAN.md before starting
/.env         # GOOGLE_SHEETS_CREDENTIALS_PATH lives here, gitignored
/render.yaml  # Render Blueprint - deploys the FastAPI service only
/.github/workflows/deploy-frontend.yml   # builds the static export, publishes to Pages
```

## Data pipeline
1. **Collect**: pull every Pokemon's data from PokeAPI (pokeapi.co) — base
   stats (HP/Attack/Defense/Sp.Atk/Sp.Def/Speed), primary and secondary type,
   abilities, height, weight, generation. Do not scrape pokemon.com; PokeAPI
   is free, structured, and covers the same data without ToS or JS-rendering
   issues.
2. **Store for review**: write the collected data to a Google Sheet as a flat
   table (one row per Pokemon, one column per feature) via the Google Sheets
   API, using a service account key at the path in
   `GOOGLE_SHEETS_CREDENTIALS_PATH` — flag clearly and stop if it's missing.
   This sheet is for feature review, not the app's runtime data store.
3. **Generate training labels**: no site has real battle outcome data, so
   simulate it. For every Pokemon pair, run a simplified damage-formula
   battle (type effectiveness × stats, with the same random-roll variance
   real battles have — crit chance, damage roll range) N times and record
   the win rate. This produces the labels the model trains on. Document the
   simulation assumptions (N, crit rate, damage roll range, whether status
   moves/abilities are modeled) in docs/PLAN.md.
4. **Feature engineer**: build the actual model input from stat
   differences (not raw values) between the two Pokemon, a type-effectiveness
   multiplier for each direction, and base-stat-total difference. Document
   the final feature list in docs/PLAN.md.

## Technical decisions
- Frontend: Next.js
- Backend: Python FastAPI, also serves the built static Next.js site at `/`
- Packaging: no Docker. Backend runs in a Python virtual environment managed
  with `uv`; frontend runs via `npm run dev`. Document the exact startup
  commands for both in the README.
- Python package manager: `uv`
- Data source: PokeAPI (pokeapi.co) — no auth required.
- Google Sheets: `GOOGLE_SHEETS_CREDENTIALS_PATH` read from `.env` in the
  project root, points to a service account JSON key.
- ML: scikit-learn (or XGBoost if it meaningfully outperforms in testing) for
  a binary classifier predicting win probability. Train on simulated battle
  outcomes. State the model choice and why in docs/PLAN.md.
- Database: SQLite, local file, created automatically on first run if it
  doesn't exist. Stores the trained-on feature table for the app to query —
  not a live copy of the Google Sheet.
- Scripts: start/stop scripts for Mac, PC, and Linux in `scripts/` — these
  activate the venv and start FastAPI, and start the Next.js dev server, no
  Docker commands involved.

## Starting point
No existing frontend or backend — this is a from-scratch build. Do the data
pipeline and model training first (in `/ml`), then wire the trained model
into a working FastAPI + Next.js app.

## Security — Google service account key
- The key file must live **outside the repo directory** (e.g. `~/secrets/`),
  never inside it. `.env` only stores the path to it via
  `GOOGLE_SHEETS_CREDENTIALS_PATH`.
- Add a `.gitignore` **before any other work**, covering `.env`, `*.db`, and any
  credential file patterns.
- Before the first commit, confirm the key was never staged:
  ```
  git log --all --full-history -- "*.json" | grep -i credential
  ```
  If anything shows up, stop and flag it — do not proceed until resolved.
- The service account must have **edit access to the one target Google Sheet
  only**, not broader Drive/Sheets API permissions.
- This repo is public — treat any accidental commit of the key as **immediately
  compromised** and flag it (so it can be revoked/rotated) rather than just
  deleting the file in a later commit.
- **Never commit notebook exports** (`docs/*.pdf`, exported `.html`). A Colab
  export embeds the `SHEET_ID` literal from the notebook source, and that sheet
  is readable without auth — publishing the ID in a public repo makes its
  contents world-readable. Gitignored; keep exports local. Deleting such a file
  in a later commit does **not** remove it: the blob stays in history and needs
  the commits rewritten.

## Deployment
Hosted as **two services**, because GitHub Pages cannot run Python. Full
walkthrough, verification commands and failure diagnosis are in docs/PLAN.md
under "Deployment" — read that before changing anything here.

- **API** — FastAPI on Render via `render.yaml`. Native Python runtime, no
  Docker. https://projetpika-api.onrender.com
- **Frontend** — static export to GitHub Pages via
  `.github/workflows/deploy-frontend.yml`.
  https://norabeaumont.github.io/projetpika/

### Hard rules

1. **Never `pip install .` for the backend.** `backend/pyproject.toml` declares
   no `[build-system]`, so setuptools flat-layout discovery finds `main.py`,
   `db.py` and `predictor.py` and refuses to build. The backend is an
   application, not a library: install dependencies only, with
   `pip install -r requirements.txt`.
2. **`backend/requirements.txt` is generated, not hand-written.** Regenerate
   after any dependency change:
   `cd backend && uv export --frozen --no-hashes --no-dev --no-emit-project -o requirements.txt`
   It exists so deployed versions match `uv.lock` exactly — critical for
   scikit-learn, since `model.joblib` must be unpickled by the version that
   wrote it (1.9.0), and `pyproject.toml`'s `>=1.9.0` would allow newer.
3. **Pin Python with `backend/.python-version`, not the `PYTHON_VERSION`
   variable.** Render's default is now 3.14, which numpy/scikit-learn may lack
   wheels for. The file tracks the latest 3.13 patch; the variable requires a
   fully qualified version that may itself lack wheels.
4. **Deployment settings must default to existing local behaviour.** All three
   are opt-in: `ALLOWED_ORIGINS` appends to the localhost CORS defaults,
   `NEXT_PUBLIC_API_URL` falls back to the port heuristic, `BASE_PATH` defaults
   to empty. `scripts/start.sh` and single-server mode must keep working with no
   environment variables set. Never turn a fallback into a hard requirement.
5. **Never commit build output.** `frontend/out/` stays gitignored; CI builds it.
   `out/.nojekyll` is created during the build — without it Pages strips
   `_next/` and the site loads unstyled.
6. **`API_URL` is a repository variable**, not a secret and not an
   environment-scoped variable. The build job declares no `environment:`, so an
   environment variable is invisible to it, and `vars.*` / `secrets.*` are
   different namespaces. It is not sensitive — it is compiled into the bundle.

### Diagnosing a broken deploy

A green tick in Render means the build succeeded. It does **not** mean the model
loaded or that CORS is right. Check the endpoints, not the dashboard.

`TypeError: Failed to fetch` in the browser is the generic message for every
blocked cross-origin call and carries no detail. Never debug it from the browser
— curl the API with an `Origin` header and read the response headers
(exact commands in docs/PLAN.md). Three distinct causes share that one message:

- **CORS** — no `access-control-allow-origin` in the response, often with HTTP
  400. Fix `ALLOWED_ORIGINS` on Render: origin only, no path, no trailing slash.
- **Stale page** — the error banner is set once in React state and never
  retries, so a tab opened while the API was down shows the error forever. Hard
  reload or a private window.
- **Cold start** — a sleeping free instance answers without CORS headers while
  waking, so the browser reports a failure rather than waiting. ~30-50s.

When a user reports a broken deployed site, reproduce it with a real browser
against the live URL before changing code. It has more than once turned out to
be working already.

## The sibling repo: pokebattle
`pokebattle` is a **backend-free static build of this frontend**, with all 11,325
pair predictions precomputed to JSON so it can be hosted without Python. It is a
snapshot, not a fork to keep in sync:

- Changing anything in `backend/` has no effect on that site. It calls no API.
- Retraining the model here does not change it either, until its three JSON
  files are regenerated and committed there.
- The two frontends have deliberately diverged. Do not "fix" one to match the
  other without being asked.
- `public/predictions.json` is keyed `"lo-hi"` by ascending Pokédex id, and each
  value is `[P(lo beats hi), P(hi beats lo), multLoHi, multHiLo]`. The first two
  are **both raw `predict_proba` outputs**, not one averaged number; the browser
  redoes the symmetric average, mirroring `backend/predictor.py`. Do not
  "simplify" this to one stored probability with the reverse derived as `1 - p`.
  The raw estimator is materially asymmetric — only 1,738 of the 11,325 rows
  have the two values summing to 1, and the sums span 0.28 to 1.58 — so a
  derived reverse would invent a number the model never produced.

## Coding standards
1. Use current, idiomatic versions of libraries as of today. This applies to
   library choices and patterns — not to architectural decisions already
   fixed above (data source, DB, packaging).
2. Keep it simple. Never over-engineer. No speculative features (no user
   accounts, no move-by-move battle animation) — the deliverable is a
   two-Pokemon picker with a win-probability output.
3. Be concise. Keep the README minimal. No emojis, ever.
4. When something breaks, find the root cause before attempting a fix. Don't
   guess — confirm with evidence, then fix the cause, not the symptom.
5. No automated test suite for MVP — manual testing only, unless
   docs/PLAN.md says otherwise.
6. Commit after each working increment. Never commit `.env`, the Google
   service account key, or the SQLite file.

## Working documentation
All planning and execution docs live in `docs/`. Read `docs/PLAN.md` before
starting any work. docs/PLAN.md must record: the battle simulation
assumptions, the final feature list, the model choice and why, and model
accuracy on a held-out set.

Also read `MEMORY.md` (how the user wants work done) before starting. It
requires logging every terminal command run in this repo to `TERMINAL.md`, with
a plain-language description and outcome for each — update it in the same
commit as the work, not afterwards.

Update `docs/PLAN.md` in the same commit as any change to: the API surface, the
data pipeline, the model or its metrics, the branch structure, or the security
rules. The plan is the source of truth; a commit that changes those without
updating it is incomplete.

## Claims about the pipeline must match the shipped code
The site publishes a methodology section. Anything asserted there is checkable
against `ml/` and `backend/`, so precision matters more than fluency:
- Do not name a library class the code does not call (the split is a grouped
  holdout, but it is **not** `GroupShuffleSplit` — see docs/PLAN.md).
- An exploratory Colab notebook exists with different seeds, different
  preprocessing and different metrics. It is not the shipped model; never quote
  its numbers on the site.
- Distinguish measured results from interpretation. Claims about *why* the model
  behaves as it does need feature attribution to back them, or explicit hedging.

This applies to material published outside the repo as well — demo video
scripts, posts, talks. They make the same checkable claims, so verify each one
against `ml/` and `backend/` before it goes out, and be clear which deployment
is being described: this repo is the live FastAPI + Render build, `pokebattle`
is the precomputed static one. Numbers that are true of Render's free tier but
not stated anywhere in this repo (spin-down and wake-up times) are fine to say,
but do not present them as something the code shows.
