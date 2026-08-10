# TERMINAL — command log

A plain-language, chronological record of every terminal command run in this
repo, what it was for, and what happened. Newest entries at the bottom. Both
"look but don't change anything" checks and commands that create or change files
are logged.

## 2026-07-21

### Setup and safety checks

1. `mkdir -p docs`
   - Makes a folder called `docs` to hold the project's planning documents.
   - Outcome: folder created.

2. `git log --all --full-history --name-only -- "*.json"`
   - Safety check. Looks back through the entire project history for any file
     ending in `.json`, because that's the file type the secret Google login key
     uses. This confirms no secret key was ever accidentally saved into the
     project. Only reads history; changes nothing.
   - Outcome: nothing listed — history is clean, no key was ever committed.

3. `uv --version`
   - Checks that `uv` (the tool that manages our Python setup) is installed.
   - Outcome: version 0.9.28 is installed.

4. `curl -s -m 8 -o /dev/null -w "HTTP %{http_code}" https://pokeapi.co/api/v2/pokemon/1/`
   - Fetches one tiny test record from PokeAPI (the free Pokemon data website) to
     confirm this computer can reach it, since we need to download data from there.
   - Outcome: "HTTP 200" — the site is reachable.

### First save point (planning + security files)

5. `git add .gitignore MEMORY.md AGENTS.md docs/PLAN.md` (then `git status`)
   - Selects four files to include in the next save: the ignore-list that keeps
     secrets out, the preferences file, the updated instructions, and the plan.
   - Outcome: four files selected and confirmed.

6. `git commit -m "Add planning docs, security requirements, gitignore, and MEMORY.md"`
   - Creates a saved snapshot (a "commit") of those four files in the project's
     local history. Stays on this computer — nothing is uploaded anywhere.
   - Outcome: snapshot `4a3a418` created, 4 files.

### Building the machine-learning workspace

7. `uv init --bare ml`
   - Sets up a new folder `ml` as a Python project (creates its config file).
   - Outcome: project created, using Python 3.13.11.

8. `uv add numpy requests` (run inside `ml`)
   - Installs two Python add-on libraries into the project: `numpy` (fast
     number-crunching, used by the battle simulation) and `requests` (used to
     download Pokemon data). Downloads them from the public Python library
     repository.
   - Outcome: installed numpy 2.5.1 and requests 2.34.2 (plus their dependencies).

### Phase 1 — collecting the Pokemon data

9. `uv run python collect.py` (run inside `ml`)
   - Runs the collection script: downloads all 151 original (Generation 1)
     Pokemon from PokeAPI, saves a copy of each raw download so we don't have to
     re-fetch, and writes a tidy table of their stats and types to
     `ml/data/pokemon.json`.
   - Outcome: all 151 Pokemon collected successfully.

### Phase 2 — simulating battles to create training data

10. `uv run python simulate.py` (run inside `ml`)
    - Runs the battle simulator: for every possible pairing of two Pokemon
      (11,325 pairs), it plays out 1,000 quick simulated battles and records how
      often the first Pokemon wins. This produces the data the prediction model
      will later learn from. All done on this computer; no internet needed.
    - Outcome: finished in 4.9 seconds, wrote 11,325 rows to
      `ml/data/battle_labels.csv`.

11. `uv run python check_sim.py` (run inside `ml`)
    - Runs a quick reality-check on the simulation results: prints a few matchups
      where we already know who should win (e.g. a legendary vs. the weakest
      Pokemon) plus some summary numbers, to catch obvious mistakes.
    - Outcome: all known matchups came out correct. About 93% of matchups have a
      clear winner; the average win rate for the lower-numbered Pokemon is ~0.40
      (expected, because Gen-1's strongest Pokemon have high dex numbers).

### Second save point (data-collection + simulation work)

12. `git status --short` (plus an ignored-files check)
    - Looks at what has changed and confirms the large auto-generated folders
      (the Python environment, the download cache) are correctly being left out
      of saves.
    - Outcome: confirmed — environment and cache folders are ignored as intended.

13. `git add -A` (then `git status --short`)
    - Selects all new and changed files for the next save (the ignore-list
      automatically keeps out the environment and cache). Then lists exactly what
      will be saved so it can be double-checked.
    - Outcome: 11 files selected (scripts, data files, lockfile, docs); no secrets
      or bulky folders included.

14. `git commit -m "Phase 1-2: Gen-1 data collection and battle simulation"`
    - Creates a saved snapshot of all the Phase 1-2 work. Local only, no upload.
    - Outcome: snapshot `c9778c3` created, 11 files.

### Phase 3 — training the prediction model

15. `uv add scikit-learn` (run inside `ml`)
    - Installs scikit-learn, the machine-learning toolkit used to train the
      win-probability model (downloads it and its dependencies).
    - Outcome: installed scikit-learn 1.9.0 (plus scipy, joblib, and others).

16. `uv run python train.py` (run inside `ml`)
    - Trains the prediction model: builds training data from the simulated
      battles, trains two candidate models, tests both on a held-out 20% they
      never saw, and saves the better one to `ml/model/`. Local compute, no
      internet.
    - Outcome: gradient-boosted-trees model won with ~94.8% accuracy on the
      held-out set (vs ~91.2% for the simpler linear model); saved to `ml/model/`.

17. `uv run python build_db.py` (run inside `ml`)
    - Builds the app's lookup database: writes the 151 Pokemon and their stats
      into a local SQLite file (`ml/data/pokemon.db`) the web app will query.
      The file is git-ignored.
    - Outcome: database built with 151 Pokemon.

18. `git status` / `git check-ignore ml/data/pokemon.db`
    - Checks what changed and confirms the SQLite database is being left out of
      saves (as intended). Read-only.
    - Outcome: confirmed the database is ignored.

19. `git add -A && git commit -m "Phase 3: feature engineering, model training, and SQLite build"`
    - Saves a snapshot of the Phase 3 work (the model code, the trained model
      file, and the doc/log updates). Local only, no upload.
    - Outcome: snapshot `d4fded1` created, 10 files.

### Phase 4 — the backend web server

20. `uv init --bare backend`
    - Sets up a new folder `backend` as a Python project (config file only).
    - Outcome: project created.

21. `uv add fastapi "uvicorn[standard]" numpy scikit-learn joblib` (inside `backend`)
    - Installs the backend's libraries: the web framework (fastapi), the web
      server (uvicorn), and the tools needed to load and run the trained model.
    - Outcome: packages installed.

22. `uv run uvicorn main:app --port 8000` (inside `backend`, run in background)
    - Starts the backend web server locally on port 8000 so it can be tested.
      Only reachable on this computer.
    - Outcome: server started; later stopped after testing.

23. Several `curl` requests to `http://127.0.0.1:8000/...`
    - Sends test requests to the running server: the info page, the Pokemon
      list, and several prediction requests (both by name and by number),
      including reverse-order and error cases.
    - Outcome: all correct - list returns 151 Pokemon; Charizard beats Venusaur
      0.994/0.006; Mewtwo beats Caterpie 0.9998; predictions are symmetric;
      duplicate pick returns a 400 error; unknown name returns a 404 error.

24. `git add -A && git commit -m "Phase 4: FastAPI backend"`
    - Saves a snapshot of the backend work. Local only, no upload.
    - Outcome: snapshot `7955333` created, 6 files.

### Phase 5 — the web page (frontend)

25. `node --version` / `npm --version`
    - Checks Node.js and npm are installed (needed to build the web page).
    - Outcome: Node 24.16.0, npm 11.13.0.

26. `npx create-next-app@latest frontend --ts --app --tailwind --eslint ...`
    - Uses the official Next.js generator to create the `frontend` folder with a
      starter web app (TypeScript, styling via Tailwind). Downloads packages.
    - Outcome: frontend created (Next.js 16, React 19).

27. `npm run build` (inside `frontend`)
    - Compiles the web page, checks the code for errors, and produces the final
      static website into `frontend/out` (which the backend serves).
    - Outcome: compiled successfully, no errors; static site generated.

28. `uv run uvicorn main:app --port 8000` (backend, background) + `curl` checks
    - Restarts the backend now that the web page is built, and confirms the
      homepage serves the actual app and the prediction API still works.
    - Outcome: homepage shows the "Pokemon Battle Predictor" title; Charizard vs
      Blastoise returns Blastoise favored 0.994 (water beats fire); sprite images
      load (HTTP 200).

29. `git add -A && git commit -m "Phase 5: Next.js frontend (animated battle ring)"`
    - Saves a snapshot of the frontend. Local only, no upload.
    - Outcome: snapshot `d2ea3ab` created, 20 files.

### Phase 6 — start/stop scripts and README

30. `chmod +x scripts/start.sh scripts/stop.sh`
    - Marks the Mac/Linux scripts as runnable (changes file permissions only).
    - Outcome: both scripts are now executable.

31. `scripts/start.sh`
    - Runs the start script: launches the backend (:8000) and the frontend dev
      server (:3000) in the background and saves their process IDs.
    - Outcome: both servers started.

32. `curl` checks on :8000 and :3000
    - Confirms both servers came up: backend returns 151 Pokemon; the frontend
      page loads with the correct title.
    - Outcome: backend 151 Pokemon; frontend HTTP 200, title correct.

33. `scripts/stop.sh`
    - Runs the stop script: stops both servers using the saved process IDs, then
      the ports are re-checked to confirm they are down.
    - Outcome: both stopped; ports :8000 and :3000 no longer respond (as wanted).

34. `git add -A && git commit -m "Phase 6: start/stop scripts and README"`
    - Saves a snapshot of the scripts and README. Local only, no upload.
    - Outcome: snapshot `1cab80b` created, 7 files.

### UI review and improvements (sprite fallback + search box)

35. Chrome headless + puppeteer-core screenshots (from a scratch folder)
    - Captured screenshots of the running app to review the visuals. Found a bug:
      one sprite intermittently failed to load and showed a broken-image icon.
    - Outcome: identified the sprite-loading issue; UI otherwise looked good.

36. `npm run build` (inside `frontend`, after the fixes)
    - Rebuilds the web page after adding the sprite fallback and search box, to
      check for errors and regenerate the static site.
    - Outcome: compiled successfully, no errors.

37. Re-captured screenshots after the fixes
    - Confirmed both sprites now load reliably, and typing in the new search box
      filters Pokemon by name (e.g. "char" -> Charmander, Charmeleon, Charizard).
    - Outcome: both improvements verified visually.

### Google Sheets export (optional)

38. `uv add gspread google-auth python-dotenv` (inside `ml`)
    - Installs the libraries for writing to Google Sheets and reading the .env
      config file.
    - Outcome: packages installed.

39. `uv run python sheets_export.py` (inside `ml`, no credentials set)
    - Runs the export to confirm it stops cleanly when the service-account key is
      not configured.
    - Outcome: halted with a clear message, exit code 2 (as intended).

40. Security-guard test: temporary .env pointing the key path inside the repo
    - Confirms the script refuses to use a key located inside the repo, then the
      temporary test files were deleted.
    - Outcome: refused with a clear message; temp files removed, nothing staged.

41. `git add -A && git commit -m "Add optional Google Sheets feature-review export"`
    - Saves a snapshot of the Sheets export work (verified no .env or key staged).
    - Outcome: snapshot `0f4eaae` created, 7 files.

42. `scripts/stop.sh`
    - Stops the backend and frontend dev servers that were left running for the
      UI review, and re-checks the ports to confirm they are down.
    - Outcome: both stopped; ports :8000 and :3000 no longer respond.

### Google Sheets export — live test (credentials configured)

43. `uv run python sheets_export.py` (inside `ml`, with .env configured)
    - Runs the export for real now that a service-account key (stored outside the
      repo) and target sheet id are set in .env. Connects to Google and writes
      the 151-row table to the sheet's first tab.
    - Outcome: exported 151 Pokemon successfully (exit code 0).

44. Read-back verification (small inline script)
    - Reads the header + first two rows back from the sheet to confirm the write
      landed. Read-only.
    - Outcome: header + bulbasaur + ivysaur returned; 152 rows total (1 header +
      151 Pokemon). Round-trip verified.

45. Sheet-vs-localhost data check (inline script)
    - Compares all 151 Pokemon across 10 shared fields between the Google Sheet
      and the app's SQLite database. Read-only.
    - Outcome: 0 mismatches - the app's data matches the Sheet exactly.

### Prediction explainer ("how this prediction was made")

46. `npm run build` (inside `frontend`, after adding the explainer)
    - Rebuilds the web page after adding the backend explanation and the
      frontend "How this prediction was made" panel.
    - Outcome: compiled successfully, no errors.

47. Headless-browser capture (Bulbasaur vs Charmander)
    - Drives the app to predict a type-advantaged matchup and screenshots the
      full page including the new explainer.
    - Outcome: verified - pipeline steps, the 9 per-matchup numbers, the
      probability math, and the model card all render correctly.

48. Headless-browser captures saved into the repo (screenshots/)
    - Captured the live homepage and an example result page (Alakazam vs Machamp)
      from localhost:3000 and saved them under screenshots/.
    - Outcome: screenshots/homepage.png and screenshots/prediction-result.png.

## 2026-08-01

Note: entries 49 onward were written at the end of the session rather than as
each command ran, which is a departure from the rule in MEMORY.md. Logged here
in order for completeness.

### Starting the app

49. `ls`/`find` around `~/vibe_engineering/projetpika`
    - Looked around the project folder to see how it is laid out. Read-only.
    - Outcome: found frontend/, backend/, ml/, scripts/, docs/, screenshots/.

50. `scripts/start.sh`
    - Starts the two servers the site needs: the Python backend on port 8000 and
      the web front end on port 3000. Leaves both running in the background.
    - Outcome: both started; logs in scripts/backend.log and scripts/frontend.log.

51. `curl` checks against `localhost:3000`, `/api/pokemon`, `/api/predict`
    - Asks each part of the running site for a response, to confirm it is alive
      and returning real data. Read-only.
    - Outcome: page returned 200; roster returned all 151 Pokemon; Charizard vs
      Blastoise predicted Blastoise 99.4%.

52. `open http://localhost:3000`
    - Opens the running site in the default web browser so it can be looked at.
    - Outcome: opened.

### Methodology section and two-colour theme

53. `npx tsc --noEmit` (run repeatedly through the work)
    - Checks the front-end code for type errors without producing any build
      output. Read-only.
    - Outcome: clean every time.

54. `npx eslint app`
    - Checks the front-end code for style and correctness problems. Read-only.
    - Outcome: one pre-existing error in the Sprite component (setState inside an
      effect). Two further errors were briefly introduced by unescaped
      apostrophes and later fixed.

55. `scripts/stop.sh` then `scripts/start.sh`
    - Stops and restarts both servers, needed because the Python backend had
      changed and only picks up new code on restart.
    - Outcome: restarted cleanly.

56. `curl http://localhost:8000/api/model`
    - Asks the backend for the new model-information endpoint, to confirm it
      returns the real training figures. Read-only.
    - Outcome: returned estimator, feature names, split protocol and both
      candidate models' scores, all read from ml/model/metrics.json.

57. Headless Chrome screenshot (`--headless --screenshot`)
    - Loads the site invisibly in the background using the copy of Chrome already
      installed and saves a picture of the page. Read-only.
    - Outcome: captured the redesigned page.

58. `npm install puppeteer-core` in a scratch folder, then `node shot.js`
    - Installs a small library that can click buttons in the background copy of
      Chrome, then runs a script that predicts a battle, opens the methodology
      panel and screenshots each state. Installed outside this repo so nothing is
      added to the project. Read-only with respect to the repo.
    - Outcome: captured collapsed, result and expanded views; no console errors;
      confirmed the disclosure button reports the correct accessibility state.

### Reading the Colab notebook export

59. `python3 -m venv` + `pip install pypdf` in a scratch folder
    - Creates a throwaway Python setup outside the repo and installs a library
      that can read text out of PDF files, so the notebook export could be read.
    - Outcome: pypdf 6.14.2 installed; no change to the project's own Python
      environment.

60. Text extraction from `docs/Pokémon Battle Predictor - Colab.pdf`
    - Reads the notebook's text so its method could be compared with the shipped
      code. Read-only.
    - Outcome: extracted all 7 pages. Revealed the notebook uses seed 42, no
      feature scaling, sklearn's GroupShuffleSplit and a pure-Python simulator —
      a different implementation from ml/, with different metrics. Recorded in
      docs/PLAN.md.

### Google Sheet access check

61. `curl` of the Sheet's CSV export URL, with no credentials
    - Tries to download the Google Sheet as a spreadsheet file without logging
      in, to find out whether anyone on the internet can read it. Read-only.
    - Outcome: HTTP 200 with the data — the sheet is readable by anyone holding
      its ID. Prompted removing the notebook PDF from the repo.

### Version control

62. `git checkout -b`, `git add`, `git commit` (several rounds)
    - Creates a branch and saves the work to it in stages.
    - Outcome: branch later renamed `gen1`; four commits.

63. `git branch -m theme-and-methodology-panel gen1`
    - Renames the working branch to `gen1`.
    - Outcome: renamed.

64. `git checkout main` + `git merge --ff-only gen1` + `git checkout -b gen2`
    - Moves the finished Gen-1 work onto the main line, then starts a new branch
      for Gen-2 development.
    - Outcome: main fast-forwarded (no merge commit); gen2 created.

65. `git tag backup-before-pdf-strip`
    - Bookmarks the current state so the next step can be undone if needed.
    - Outcome: tag created.

66. `git checkout -B pdfstrip <commit>` + `git cherry-pick` + `git rm --cached`
    + `git commit --amend` + `git branch -f`
    - Rebuilds the last two saved states without the notebook PDF in them, so the
      Google Sheet ID is not stored in the project's history, then points all
      three branches at the rebuilt versions. Rewrites history.
    - Outcome: PDF gone from every branch; the PDF itself still on disk and now
      ignored; code identical apart from the .gitignore addition. Confirmed the
      PDF had never been pushed, so the ID was never publicly exposed.

67. Verification greps (`git ls-tree`, `git rev-list --objects`, `git grep`)
    - Searches the whole project history for the PDF and for the Sheet ID, to
      confirm both are gone. Read-only.
    - Outcome: no matches on any branch. Old copy remains only under the backup
      tag, which is local and unpushed.

## 2026-08-02

### Publishing and the sibling static repo

68. `git tag -d` + `git reflog expire` + `git gc --prune=now`
    - Deletes the safety bookmark and permanently clears the leftover copy of
      the notebook PDF from the project's storage. Irreversible.
    - Outcome: PDF gone from all reachable objects; no tags remain.

69. `git push origin main gen1` and `git push -u origin gen2`
    - Uploads the finished work and both branches to GitHub for the first time
      in a while. Publishes to a public repository.
    - Outcome: main updated, gen1 and gen2 created on the remote. Confirmed
      afterwards that no branch on the remote contains the PDF.

70. Headless-browser recapture of `screenshots/`
    - Re-photographs the running site because the stored images still showed the
      old red/blue theme.
    - Outcome: both images refreshed against the current build; the example
      matchup still reads Alakazam 96.4%.

### Static export for the pokebattle repo

71. Precompute script run against the trained model (`uv run python`)
    - Asks the saved model for its prediction on all 11,325 pairs at once and
      writes the answers to JSON, so a copy of the website can run with no
      Python server at all.
    - Outcome: pokemon.json (24 KB), predictions.json (355 KB), model.json
      (4 KB). Spot-check matched the live app exactly (96.4%).

72. `npm install`, `npx tsc --noEmit`, `npm run build` in the new repo
    - Installs dependencies, checks for type errors, and builds the static site.
    - Outcome: all clean; site built to out/.

73. `python3 -m http.server 4321` + headless browser check
    - Serves the built files locally and drives the page to confirm it works
      with no backend running.
    - Outcome: identical results to the API version, and zero network requests
      to port 8000.

### Deploying this repo (two services)

74. `npx tsc --noEmit`, `npx eslint app` after the CORS and API-URL changes
    - Re-checks the code after making the API address and allowed origins
      configurable. Read-only.
    - Outcome: types clean; only the known pre-existing Sprite warning.

75. `BASE_PATH=/projetpika NEXT_PUBLIC_API_URL=... npm run build`
    - Rehearses exactly what the GitHub Actions workflow will do, to confirm the
      deployed build points at the right API and prefixes its asset paths.
    - Outcome: API address baked into the bundle; assets correctly prefixed with
      /projetpika/. A plain `npm run build` afterwards restored the local build.

76. `git commit` then `git push origin main` (deployment config)
    - Saves the deployment settings and uploads them. The first push reported
      "everything up-to-date" because the commit had landed on the gen2 branch
      rather than main - the workflow only runs from main, so it would have sat
      inert there.
    - Outcome: corrected with `git checkout main` and `git merge --ff-only gen2`,
      then pushed both branches. gen1 left pinned at 3e0d8a2 as docs/PLAN.md
      requires.

77. Secret audit of the whole history (`git log --all --full-history`,
    `git grep` across all commits)
    - Searches every commit ever made for the .env file, credential-shaped
      files, the Google Sheet ID, API keys, private keys, and email addresses,
      to confirm nothing sensitive is public. Read-only.
    - Outcome: clean on every check. Only .env and the notebook PDF exist on
      disk, both correctly gitignored.

## 2026-08-03

### Getting the Render deploy working

78. `pip install --dry-run .` inside a throwaway virtual environment
    - Reproduces locally exactly what Render ran, to find out why the deploy
      failed. Read-only; installs nothing.
    - Outcome: reproduced the failure — "Multiple top-level modules discovered
      in a flat-layout: ['predictor', 'db', 'main']". The build command was
      trying to install the backend as if it were a reusable library.

79. `uv export --frozen --no-hashes --no-dev --no-emit-project -o requirements.txt`
    - Writes out the exact dependency versions from the lock file into the
      format the hosting service understands.
    - Outcome: 67 pinned packages, including scikit-learn 1.9.0 — the same
      version that saved the model file, which matters because a model can only
      be reloaded by the version that wrote it.

80. `uv venv --python 3.13` + `uv pip install --dry-run -r requirements.txt`
    - Checks the whole dependency list actually resolves on the Python version
      the server will use, before deploying again. Read-only.
    - Outcome: all packages resolved cleanly. Deploy succeeded after this.

### Verifying the live site

81. `curl` against the deployed API (`/api/pokemon`, `/api/predict`, `/api/model`)
    - Asks the public API for data directly, without a browser, to confirm it is
      genuinely working. Read-only.
    - Outcome: all returned 200. The prediction matched the local answer exactly
      (alakazam 0.9643), proving the model file loaded correctly on the server.

82. `curl -X OPTIONS` with an `Origin` header
    - Asks the API whether it is willing to accept requests from the public
      website address. This is the check a browser makes invisibly. Read-only.
    - Outcome: first run returned 400 with no permission header — the cause of
      the "failed to fetch" error. After ALLOWED_ORIGINS was set, it returned
      200 with the correct header.

83. Headless browser load of the live site, caching disabled
    - Opens the real public website exactly as a visitor would and reports every
      network request and error. Read-only.
    - Outcome: page loaded, roster populated, prediction returned "Blastoise is
      favoured with a 99.4% win chance", no failed requests and no console
      errors. The site was already working; the reported error was a stale
      browser tab.

## 2026-08-10

### Confirming how the static site stores its predictions

Asked which of two possible layouts the precomputed static site had shipped.
These commands answer that from evidence rather than memory. Some of them look
at the sibling `pokebattle` folder, which has no log of its own, so they are
recorded here. All read-only.

84. `ls` and `find` across the project folder and `~/vibe_engineering`
    - Looks for where the precomputed prediction data actually lives, since this
      repo turned out not to contain any.
    - Outcome: found it in the sibling folder `pokebattle`, not here. This repo
      holds the live API version; that one holds the static version.

85. `python3` one-liner reading `pokebattle/public/predictions.json`
    - Opens the precomputed data file and reports its shape: how many entries,
      what the keys look like, and what each value contains.
    - Outcome: 11,325 entries, keyed like `"1-4"` by the two Pokémon numbers
      lowest-first, and each value is a list of four numbers rather than the
      single win probability that had been assumed.

86. `python3` check on those four numbers
    - Adds up the first two numbers in every entry, and lists the distinct
      values of the last two, to work out what each position means.
    - Outcome: the last two are type multipliers (0, 0.25, 0.5, 1, 2, 4). The
      first two are the model's raw output for each ordering: they sum to
      exactly 1 in only 1,738 of 11,325 entries, with sums ranging 0.28 to 1.58.
      This is direct measurement of how asymmetric the raw model is.

87. `grep` and `sed` over `pokebattle/app/page.tsx`
    - Reads the site's own code to see what it does with those two numbers.
    - Outcome: it averages them in the browser — `(pForward + (1 - pReverse)) / 2`
      — the same formula as `backend/predictor.py`. So the static site stores
      both raw values and reproduces the symmetric average, rather than storing
      one averaged number. Nothing is faked by deriving `1 - p`.

88. `git log`, `git status`, `git ls-files` in `pokebattle`
    - Confirms which version is actually published and whether anything is
      unsaved.
    - Outcome: three commits, clean working tree, `public/predictions.json`
      tracked, and the built copy in `out/` byte-identical to it.

89. `python3` rounding check + `diff` of the two copies
    - Checks whether the two displayed percentages still add to exactly 100
      after being rounded to four decimal places.
    - Outcome: 849 of 11,325 pairs round to a total of 1.0001 instead of 1. The
      underlying maths is exact; only the rounded display drifts, by at most
      0.0001. Noted, not fixed.

### Building a shot list for a demo video

90. `wc -l`, `ls`, `find`, and `grep` across `ml/`, `backend/`, `frontend/`,
    `render.yaml`, `.github/workflows/`, `docs/PLAN.md` and `AGENTS.md`
    - Reads the pipeline files to find, for each line of a video script, the
      exact file and line numbers that show that step on screen. Read-only.
    - Outcome: every claim in the script checked out against the code — 151
      Gen-1 Pokémon, 1,000 simulations per pair, the crit chance and damage
      variance, the 9 features, the 80/20 grouped split, and
      HistGradientBoosting winning on log loss (0.1162 against 0.2272).

91. `uv run --with openpyxl python build_shotlist.py`
    - Runs a small throwaway script to write the script-to-files mapping as a
      spreadsheet. The `--with` flag borrows the spreadsheet library just for
      this one run and installs nothing permanently.
    - Outcome: wrote `~/vibe_engineering/tiktok-script-shotlist.xlsx`, 11 rows,
      deliberately outside both repos so it is never committed.

92. `uv run --with openpyxl python -c "..."` reading the file back
    - Opens the spreadsheet that was just written to confirm it is valid and
      populated, rather than assuming it worked.
    - Outcome: opens cleanly, 12 rows including the header, both columns filled.

### Saving the documentation updates

93. `git branch -vv`, `git status`, and a read of the deploy workflow's trigger
    - Checks which branch is active, what is unsaved, and whether saving would
      set the public site rebuilding. Read-only.
    - Outcome: on `main` with only `AGENTS.md` and `TERMINAL.md` modified. The
      Pages workflow only runs for changes under `frontend/`, so a
      documentation-only save triggers no rebuild. `gen1` confirmed still pinned
      at 3e0d8a2 as docs/PLAN.md requires.

94. `git add AGENTS.md TERMINAL.md` then `git commit`
    - Saves today's two documentation updates as one snapshot: the note in
      AGENTS.md recording how the sibling site stores its predictions, the rule
      that video scripts and posts must match the shipped code, and this day's
      command log. Stays on this computer — nothing is uploaded.
    - Outcome: snapshot created on `main`, 2 files changed, not uploaded. A
      snapshot cannot record its own reference number, so as elsewhere in this
      log the number is filled in by the next entry.
