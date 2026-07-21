# TERMINAL — command log

A chronological log of terminal commands run in this repo, with a plain-language
description and outcome for each. Newest entries at the bottom. Read-only checks
and mutating commands are both logged.

## 2026-07-21

1. `mkdir -p docs`
   - Create the `docs/` directory for planning docs.
   - Outcome: created.

2. `git log --all --full-history --name-only -- "*.json"`
   - Security check: list every JSON file ever committed, to confirm no
     service-account key was leaked into git history.
   - Outcome: empty output — history clean.

3. `uv --version`
   - Check the `uv` Python package manager is installed.
   - Outcome: uv 0.9.28.

4. `curl -s -m 8 -o /dev/null -w "HTTP %{http_code}" https://pokeapi.co/api/v2/pokemon/1/`
   - Network probe: confirm PokeAPI (the data source) is reachable.
   - Outcome: HTTP 200 — reachable.

5. `git add .gitignore MEMORY.md AGENTS.md docs/PLAN.md`
   - Stage the planning + security files for commit.
   - Outcome: 4 files staged.

6. `git commit -m "Add planning docs, security requirements, gitignore, and MEMORY.md"`
   - Record the planning/security increment to git history (local only, no push).
   - Outcome: commit `4a3a418`, 4 files changed.

7. `uv init --bare ml`
   - Initialize `ml/` as a uv-managed Python project (creates `pyproject.toml`).
   - Outcome: project initialized, CPython 3.13.11.

8. `uv add numpy requests` (run in `ml/`)
   - Add numpy (vectorized sim math) and requests (PokeAPI downloads); creates
     `ml/.venv` and downloads the packages from PyPI.
   - Outcome: installed numpy 2.5.1, requests 2.34.2 (+ deps).

9. `uv run python collect.py` (run in `ml/`)
   - Download all 151 Gen-1 Pokemon from PokeAPI, cache raw responses under
     `ml/data/cache/`, write cleaned table to `ml/data/pokemon.json`.
   - Outcome: collected 151 Pokemon successfully.

10. `uv run python simulate.py` (run in `ml/`)
    - Simulate 1000 battles for each of the 11,325 Gen-1 pairs; write win-rate
      labels to `ml/data/battle_labels.csv`. Local compute, no network.
    - Outcome: done in 4.9s, 11,325 rows.

11. `uv run python check_sim.py` (run in `ml/`)
    - Sanity-check the labels: print known matchups + aggregate stats.
    - Outcome: matchups validated; ~93% decisive, mean lower-id win rate ~0.40.
