"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// Where the API lives, in priority order:
//   1. NEXT_PUBLIC_API_URL   - set at build time when the site is deployed
//      separately from the API (e.g. static site on Pages, FastAPI on Render).
//   2. localhost:8000        - the dev server runs on :3000, the API on :8000.
//   3. same-origin           - when FastAPI serves the built site itself.
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" && window.location.port === "3000"
    ? "http://localhost:8000"
    : "");

type Pokemon = {
  id: number;
  name: string;
  type_primary: string;
  type_secondary: string | null;
};

type Side = { id: number; name: string; win_probability: number };

type Feature = {
  name: string;
  label: string;
  kind: "stat" | "type";
  a?: number;
  b?: number;
  value: number;
};
type Candidate = {
  model: string;
  accuracy: number;
  log_loss: number;
  brier: number;
};
type Evaluation = {
  scheme: string;
  group_key: string;
  test_fraction: number;
  seed: number;
  train_pairs: number;
  test_pairs: number;
  train_rows: number;
  test_rows: number;
  augmentation: string;
  selection_metric: string;
  selected: string;
};
type ModelInfo = {
  library: string;
  library_version: string;
  estimator: string;
  method: string;
  held_out_accuracy: number;
  pokemon_count: number;
  training_pairs: number;
  sims_per_pair: number;
  simulated_battles: number;
  n_features: number;
  feature_names: string[];
  evaluation: Evaluation;
  candidates: Candidate[];
};
type Explain = {
  features: Feature[];
  math: {
    model_raw_a_vs_b: number;
    model_raw_b_beats_a: number;
    symmetric_average: number;
  };
  model: ModelInfo;
};
type Prediction = { a: Side; b: Side; explain: Explain };

// Two-colour scheme: dusty blue and steel grey (see globals.css).
const DUSTY = "#56789B";
const DUSTY_LIGHT = "#8AA6C0";
const DUSTY_PALE = "#B9CAD9";
const STEEL = "#7E868F";
const STEEL_LIGHT = "#AAB2BA";

const TYPE_COLORS: Record<string, string> = {
  normal: "#A8A77A", fire: "#EE8130", water: "#6390F0", electric: "#F7D02C",
  grass: "#7AC74C", ice: "#96D9D6", fighting: "#C22E28", poison: "#A33EA1",
  ground: "#E2BF65", flying: "#A98FF3", psychic: "#F95587", bug: "#A6B91A",
  rock: "#B6A136", ghost: "#735797", dragon: "#6F35FC", dark: "#705746",
  steel: "#B7B7CE", fairy: "#D685AD",
};

/** Hex -> rgba string, so type hues can be tinted down into the neutral scheme. */
function tint(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

// Large official artwork first; on failure fall back to the tiny default sprite.
const artworkUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
const smallSpriteUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function TypeBadge({ type }: { type: string }) {
  const c = TYPE_COLORS[type] ?? "#8A8A8A";
  return (
    <span
      className="rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide"
      style={{
        backgroundColor: tint(c, 0.14),
        border: `1px solid ${tint(c, 0.35)}`,
        color: tint(c, 0.95),
      }}
    >
      {cap(type)}
    </span>
  );
}

type Phase = "idle" | "fighting" | "done";

/** Pokemon image with graceful fallback: official art -> small sprite -> placeholder. */
function Sprite({
  id,
  name,
  fighting,
}: {
  id: number;
  name: string;
  fighting: boolean;
}) {
  const sources = useMemo(() => [artworkUrl(id), smallSpriteUrl(id)], [id]);
  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setIdx(0);
    setLoaded(false);
  }, [id]);

  const exhausted = idx >= sources.length;

  return (
    <div className="relative flex h-full w-full items-center justify-center">
      {!loaded && !exhausted && (
        <div className="shimmer absolute inset-4 rounded-full" aria-hidden />
      )}
      {!exhausted ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${id}-${idx}`}
          src={sources[idx]}
          alt={name}
          width={192}
          height={192}
          loading="eager"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setIdx((i) => i + 1);
          }}
          className={`h-full w-full object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)] transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          } ${fighting ? "sprite-fighting" : "sprite-idle"}`}
        />
      ) : (
        <div
          className="flex h-28 w-28 flex-col items-center justify-center rounded-full border border-white/15 bg-white/5 text-center"
          title={cap(name)}
        >
          <span className="text-3xl" aria-hidden>
            ⚡
          </span>
          <span className="mt-1 px-1 text-[10px] uppercase tracking-wide text-white/60">
            {cap(name)}
          </span>
        </div>
      )}
    </div>
  );
}

/** Type-to-search picker: filter Pokemon by name, click or Enter to select. */
function SearchSelect({
  list,
  value,
  onChange,
  accent,
  label,
}: {
  list: Pokemon[];
  value: number | null;
  onChange: (id: number) => void;
  accent: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const selected = value !== null ? list.find((p) => p.id === value) : undefined;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || String(p.id) === q,
    );
  }, [list, query]);

  // Close when clicking outside.
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const choose = (p: Pokemon) => {
    onChange(p.id);
    setOpen(false);
    setQuery("");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[highlight]) choose(filtered[highlight]);
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  };

  return (
    <div ref={boxRef} className="relative w-full">
      <input
        type="text"
        aria-label={label}
        value={open ? query : selected ? cap(selected.name) : ""}
        placeholder={
          open ? (selected ? cap(selected.name) : "Search…") : "Search…"
        }
        onFocus={() => {
          setOpen(true);
          setQuery("");
          setHighlight(0);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setHighlight(0);
        }}
        onKeyDown={onKeyDown}
        className="w-full cursor-text rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-white/40"
        style={{ caretColor: accent }}
      />

      {open && (
        <ul
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-white/15 bg-slate-900/95 py-1 shadow-xl backdrop-blur"
          role="listbox"
        >
          {filtered.length === 0 && (
            <li className="px-3 py-2 text-sm text-white/50">No matches</li>
          )}
          {filtered.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => choose(p)}
                onMouseEnter={() => setHighlight(i)}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${
                  i === highlight ? "bg-white/10" : ""
                } ${p.id === value ? "font-bold" : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={smallSpriteUrl(p.id)}
                  alt=""
                  width={28}
                  height={28}
                  loading="lazy"
                  className="h-7 w-7 shrink-0 object-contain"
                />
                <span className="text-white/50">#{p.id}</span>
                <span>{cap(p.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A win chance ready to render: `value` drives the bar, `label` the text. */
type WinPct = { value: number; label: string };

/** Smallest chance we state as a figure; anything rarer is shown as a bound. */
const PCT_FLOOR = 0.1;

const round1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Turn a matchup into the two win chances shown in the UI, guaranteeing they
 * add up to exactly 100%.
 *
 * The backend guarantees P(A) + P(B) === 1, but rounding each side on its own
 * can break that: 0.0005 and 0.9995 would render as 0.1% and 100%. So round the
 * underdog and give the favourite whatever is left over.
 *
 * A live-but-tiny underdog is then shown as `<0.1%` rather than `0%`, with the
 * favourite mirrored as `>99.9%`, so a lopsided matchup never claims a
 * certainty the model didn't predict. Genuine 0 and 1 keep their flat labels.
 */
function winPercents(probA: number, probB: number): [WinPct, WinPct] {
  const underdogIsA = probA <= probB;
  const underdogProb = underdogIsA ? probA : probB;

  const underdogPct = round1(underdogProb * 100);
  let underdog: WinPct;
  let favourite: WinPct;

  if (underdogPct === 0 && underdogProb > 0) {
    underdog = { value: PCT_FLOOR, label: `<${PCT_FLOOR}%` };
    favourite = { value: 100 - PCT_FLOOR, label: `>${round1(100 - PCT_FLOOR)}%` };
  } else {
    underdog = { value: underdogPct, label: `${underdogPct}%` };
    const favouritePct = round1(100 - underdogPct);
    favourite = { value: favouritePct, label: `${favouritePct}%` };
  }

  return underdogIsA ? [underdog, favourite] : [favourite, underdog];
}

function Corner({
  side,
  poke,
  list,
  onChange,
  phase,
  pct,
  isWinner,
}: {
  side: "a" | "b";
  poke: Pokemon | undefined;
  list: Pokemon[];
  onChange: (id: number) => void;
  phase: Phase;
  pct: WinPct | null;
  isWinner: boolean;
}) {
  const cornerClass = side === "a" ? "corner-a" : "corner-b";
  const accent = side === "a" ? STEEL_LIGHT : DUSTY_LIGHT;

  return (
    <div
      className={`${cornerClass} relative flex w-full flex-col items-center gap-4 rounded-2xl border border-white/10 p-5 backdrop-blur-sm transition-all ${
        phase === "done" && isWinner ? "winner-glow" : ""
      } ${phase === "done" && !isWinner ? "opacity-60 saturate-50" : ""}`}
    >
      <div
        className="text-xs font-bold uppercase tracking-widest"
        style={{ color: accent }}
      >
        {side === "a" ? "Side A" : "Side B"}
      </div>

      <div className="flex h-40 w-40 items-center justify-center sm:h-48 sm:w-48">
        {poke ? (
          <Sprite id={poke.id} name={poke.name} fighting={phase === "fighting"} />
        ) : (
          <div className="h-full w-full animate-pulse rounded-xl bg-white/5" />
        )}
      </div>

      <div className="text-center">
        <div className="text-xl font-extrabold">{poke ? cap(poke.name) : "—"}</div>
        <div className="mt-1 flex justify-center gap-1.5">
          {poke && <TypeBadge type={poke.type_primary} />}
          {poke?.type_secondary && <TypeBadge type={poke.type_secondary} />}
        </div>
      </div>

      <SearchSelect
        list={list}
        value={poke?.id ?? null}
        onChange={onChange}
        accent={accent}
        label={`Search side ${side === "a" ? "A" : "B"} Pokémon`}
      />

      {pct !== null && (
        <div className="fade-up w-full">
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-xs uppercase tracking-wide text-white/70">
              Win chance
            </span>
            <span className="text-2xl font-black" style={{ color: accent }}>
              {pct.label}
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-black/40">
            <div
              className="prob-fill h-full rounded-full"
              style={{ width: `${pct.value}%`, backgroundColor: accent }}
            />
          </div>
          {isWinner && (
            <div
              className="mt-2 text-center text-sm font-semibold tracking-wide"
              style={{ color: DUSTY_PALE }}
            >
              Higher predicted probability
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const pct2 = (x: number) => `${(x * 100).toFixed(2)}%`;

/** Precise names for the engineered features, keyed by the raw variable name. */
const FEATURE_LABELS: Record<string, string> = {
  hp_diff: "HP differential",
  attack_diff: "Attack differential",
  defense_diff: "Defense differential",
  sp_attack_diff: "Special Attack differential",
  sp_defense_diff: "Special Defense differential",
  speed_diff: "Speed differential",
  bst_diff: "Base-stat-total differential",
};

/** Human-readable name for a candidate estimator id from metrics.json. */
const ESTIMATOR_LABELS: Record<string, string> = {
  logistic_regression: "LogisticRegression",
  hist_gradient_boosting: "HistGradientBoostingClassifier",
};

function typeNote(mult: number): string {
  if (mult === 0) return "no effect (0×)";
  if (mult >= 4) return "doubly super-effective (4×)";
  if (mult >= 2) return "super-effective (2×)";
  if (mult <= 0.25) return "barely effective (0.25×)";
  if (mult < 1) return "not very effective (0.5×)";
  return "normal damage (1×)";
}

/** Coloured chip showing which Pokemon a stat difference favours. */
function FavorChip({
  value,
  aName,
  bName,
}: {
  value: number;
  aName: string;
  bName: string;
}) {
  if (value === 0) {
    return (
      <span className="rounded-md bg-white/[0.07] px-2 py-0.5 font-mono text-xs text-white/60">
        0
      </span>
    );
  }
  const favorsA = value > 0;
  const base = favorsA ? STEEL : DUSTY;
  return (
    <span
      className="rounded-md px-2 py-0.5 font-mono text-xs font-medium"
      style={{
        backgroundColor: tint(base, 0.16),
        border: `1px solid ${tint(base, 0.3)}`,
        color: favorsA ? STEEL_LIGHT : DUSTY_LIGHT,
      }}
    >
      {value > 0 ? `+${value}` : value} · {favorsA ? aName : bName}
    </span>
  );
}

/** "How this prediction was made" — the pipeline, the 9 inputs, and the math. */
function Explainer({
  explain,
  aName,
  bName,
}: {
  explain: Explain;
  aName: string;
  bName: string;
}) {
  const { features, math, model } = explain;
  const stats = features.filter((f) => f.kind === "stat");
  const types = features.filter((f) => f.kind === "type");
  const typeA = types.find((t) => t.name === "type_mult_a_vs_b")?.value ?? 1;
  const typeB = types.find((t) => t.name === "type_mult_b_vs_a")?.value ?? 1;

  const steps = [
    {
      n: 1,
      title: "Data acquisition",
      body: `Ingest all ${model.pokemon_count} Generation-I species from PokeAPI — six base stats plus primary/secondary typing.`,
      tag: "collect.py · requests",
    },
    {
      n: 2,
      title: "Label generation",
      body: `Simulate ${model.sims_per_pair.toLocaleString()} stochastic battles for each of the ${model.training_pairs.toLocaleString()} unordered pairs; threshold the empirical win rate at 0.5 into a binary target.`,
      tag: "simulate.py · numpy",
    },
    {
      n: 3,
      title: "Feature engineering & training",
      body: `Encode each ordered matchup as a ${model.n_features}-dimensional pairwise-difference vector, then fit and benchmark candidate classifiers on a grouped holdout.`,
      tag: `train.py · ${model.library}`,
    },
    {
      n: 4,
      title: "Inference",
      body: `Reconstruct the identical feature vector at request time and score it with predict_proba, symmetrised across both orderings.`,
      tag: "predictor.py",
    },
  ];

  return (
    <section className="fade-up mt-10 w-full rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="text-center text-xl font-bold tracking-tight">
        Model pipeline &amp; inference trace
      </h2>
      <p className="mx-auto mt-1 max-w-2xl text-center text-sm text-white/55">
        A supervised binary classifier trained on Monte Carlo battle simulations.
        Below: the engineered feature vector for this matchup, and the forward
        pass that turned it into a calibrated probability.
      </p>

      {/* Pipeline */}
      <ol className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s) => (
          <li
            key={s.n}
            className="rounded-xl border border-white/10 bg-black/20 p-4"
          >
            <div className="flex items-center gap-2">
              <span
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold"
                style={{
                  backgroundColor: tint(DUSTY, 0.25),
                  border: `1px solid ${tint(DUSTY_LIGHT, 0.4)}`,
                  color: DUSTY_PALE,
                }}
              >
                {s.n}
              </span>
              <span className="text-sm font-semibold">{s.title}</span>
            </div>
            <p className="mt-2 text-sm text-white/65">{s.body}</p>
            <code className="mt-2 block text-[11px] text-white/40">{s.tag}</code>
          </li>
        ))}
      </ol>

      {/* The 9 inputs */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-semibold">
            Feature engineering{" "}
            <span className="font-normal text-white/45">
              — design matrix row, {model.n_features}-D
            </span>
          </h3>
          <p className="mb-3 mt-1 text-xs leading-relaxed text-white/45">
            Each observation is an <em>ordered</em> pair (A, B) encoded as pairwise
            differences <code className="text-white/60">x = A − B</code> rather than
            raw stats. Differencing makes the representation translation-invariant
            and sign-antisymmetric under swapping the two sides, so the encoding
            itself carries the structure of the problem.
          </p>
          <ul className="space-y-1.5">
            {stats.map((f) => (
              <li
                key={f.name}
                className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-sm">
                    {FEATURE_LABELS[f.name] ?? f.label}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-white/45">
                    <code style={{ color: tint(DUSTY_PALE, 0.75) }}>{f.name}</code>
                    <span>
                      {f.a} − {f.b}
                    </span>
                  </div>
                </div>
                <FavorChip value={f.value} aName={cap(aName)} bName={cap(bName)} />
              </li>
            ))}
            <li className="rounded-lg bg-black/20 px-3 py-2">
              <div className="text-sm">Type-effectiveness multipliers</div>
              <div className="mt-0.5 text-xs text-white/45">
                <code style={{ color: tint(DUSTY_PALE, 0.75) }}>
                  type_mult_a_vs_b
                </code>
                ,{" "}
                <code style={{ color: tint(DUSTY_PALE, 0.75) }}>
                  type_mult_b_vs_a
                </code>{" "}
                — directional, so they are ordered rather than differenced
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: STEEL_LIGHT }}>{cap(aName)} → {cap(bName)}</span>
                  <span className="text-white/70">{typeNote(typeA)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: DUSTY_LIGHT }}>{cap(bName)} → {cap(aName)}</span>
                  <span className="text-white/70">{typeNote(typeB)}</span>
                </div>
              </div>
            </li>
          </ul>
        </div>

        {/* The math */}
        <div>
          <h3 className="font-semibold">
            Inference{" "}
            <span className="font-normal text-white/45">
              — forward pass &amp; symmetrisation
            </span>
          </h3>
          <p className="mb-3 mt-1 text-xs leading-relaxed text-white/45">
            The estimator is not exactly antisymmetric on its own, so the two
            orderings are evaluated independently and averaged. This enforces
            P(A) + P(B) = 1 by construction, making the output invariant to which
            Pokémon you picked first.
          </p>
          <ol className="space-y-2 text-sm">
            <li className="rounded-lg bg-black/20 px-3 py-2">
              The full {model.n_features}-D vector is scored in a single call —{" "}
              <code className="break-all text-white/70">
                {model.estimator}.{model.method}()
              </code>{" "}
              from {model.library} {model.library_version}.
            </li>
            <li className="rounded-lg bg-black/20 px-3 py-2">
              <span className="text-white/60">Forward pass</span> — x = A − B (
              {cap(aName)} vs {cap(bName)}) →{" "}
              <b className="font-mono">{pct2(math.model_raw_a_vs_b)}</b>
            </li>
            <li className="rounded-lg bg-black/20 px-3 py-2">
              <span className="text-white/60">Reverse pass</span> — x = B − A (
              {cap(bName)} vs {cap(aName)}) →{" "}
              <b className="font-mono">{pct2(math.model_raw_b_beats_a)}</b>
            </li>
            <li
              className="rounded-lg px-3 py-2"
              style={{
                backgroundColor: tint(DUSTY, 0.12),
                border: `1px solid ${tint(DUSTY, 0.3)}`,
              }}
            >
              <span className="text-white/60">Symmetrised estimate</span> —{" "}
              <code className="text-xs text-white/70">
                (p_fwd + (1 − p_rev)) / 2
              </code>{" "}
              →{" "}
              <b className="font-mono" style={{ color: DUSTY_PALE }}>
                {pct2(math.symmetric_average)}
              </b>{" "}
              for {cap(aName)}
            </li>
          </ol>
        </div>
      </div>

    </section>
  );
}

/** Validation protocol, the candidate bake-off, and why the boosted trees won.
 *  Matchup-independent, so it renders at the page foot whether or not a
 *  prediction has been run. */
function Methodology({ model }: { model: ModelInfo }) {
  const ev = model.evaluation;
  const candidates = model.candidates ?? [];
  const best = candidates.find((c) => c.model === ev?.selected);
  const baseline = candidates.find((c) => c.model !== ev?.selected);

  if (!ev) return null;

  const cell = "px-3 py-2 text-right font-mono text-xs";

  return (
    <div>
      <h3 className="text-center text-lg font-bold tracking-tight">
        Validation &amp; model selection
      </h3>
      <p className="mx-auto mt-1 max-w-2xl text-center text-sm text-white/55">
        How the training data was partitioned, what was compared, and why{" "}
        {model.estimator} was the estimator that shipped.
      </p>
      <p className="mx-auto mt-4 max-w-2xl rounded-lg border border-white/10 bg-black/20 px-4 py-2.5 text-center text-xs leading-relaxed text-white/50">
        <span className="font-medium text-white/70">Summary:</span> An 80/20
        grouped split held both directions of every matchup together, preventing
        leakage. Two classification model candidates — Logistic Regression and
        HistGradientBoostingClassifier — were trained on the larger portion,
        tested against the held-out 20%, then judged by the strength of their
        calibration (via log loss and Brier score). The latter, posting lower log
        loss and Brier score, shipped.
      </p>

      {/* Protocol */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-semibold">Partitioning strategy</div>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            A <b className="text-white/80">grouped holdout</b> is applied on the
            unordered pair, holding out{" "}
            <code className="text-white/70">
              {Math.round(ev.test_fraction * 100)}%
            </code>{" "}
            of pairs under a fixed seed (
            <code className="text-white/70">{ev.seed}</code>) for reproducibility.
            Grouping by pair — rather than a plain random row split — guarantees a
            pair&apos;s two rows are never separated: the split is decided on the
            original {model.training_pairs.toLocaleString()} pairs, before
            augmentation expands each one into its forward and
            mirrored direction, so both always land in the same fold.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            This is the critical control: a random row-level split would place
            A-vs-B in train and B-vs-A in test. Those are the same matchup with a
            flipped label, so the test score would be inflated by leakage.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-white/45">
            Caveat: every figure here comes from a{" "}
            <b className="text-white/60">single held-out split</b> — not
            cross-validated. A different seed would plausibly shift accuracy, log
            loss, and Brier score by a small amount. At{" "}
            {(ev.train_rows + ev.test_rows).toLocaleString()} {" "} rows, that
            split-to-split variance is likely modest, but it hasn&apos;t been
            measured — doing so would mean re-running the split under several
            seeds, or switching to k-fold cross-validation, and reporting the
            resulting spread rather than a single point estimate.
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-semibold">
            Label symmetry as data augmentation
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            Every pair is expanded into both orderings with the label flipped,
            doubling the row count and teaching the model the antisymmetry
            constraint P(A beats B) = 1 − P(B beats A) directly from data rather
            than imposing it architecturally.
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            {[
              ["Train pairs", ev.train_pairs.toLocaleString()],
              ["Test pairs", ev.test_pairs.toLocaleString()],
              ["Train rows", ev.train_rows.toLocaleString()],
              ["Test rows", ev.test_rows.toLocaleString()],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <dt className="text-white/45">{k}</dt>
                <dd className="font-mono text-white/75">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Bake-off */}
      {candidates.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-white/10 bg-black/20">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-white/45">
                <th className="px-3 py-2 text-left font-medium">Candidate</th>
                <th className="px-3 py-2 text-right font-medium">Accuracy</th>
                <th className="px-3 py-2 text-right font-medium">Log loss ↓</th>
                <th className="px-3 py-2 text-right font-medium">Brier ↓</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const isBest = c.model === ev.selected;
                return (
                  <tr
                    key={c.model}
                    style={
                      isBest
                        ? { backgroundColor: tint(DUSTY, 0.12) }
                        : undefined
                    }
                  >
                    <td className="px-3 py-2 text-left">
                      <span
                        className="font-mono text-xs"
                        style={{ color: isBest ? DUSTY_PALE : undefined }}
                      >
                        {ESTIMATOR_LABELS[c.model] ?? c.model}
                      </span>
                      {isBest && (
                        <span
                          className="ml-2 rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide"
                          style={{
                            backgroundColor: tint(DUSTY, 0.2),
                            color: DUSTY_PALE,
                          }}
                        >
                          selected
                        </span>
                      )}
                    </td>
                    <td className={cell}>{pct2(c.accuracy)}</td>
                    <td
                      className={cell}
                      style={{ color: isBest ? DUSTY_PALE : undefined }}
                    >
                      {c.log_loss.toFixed(4)}
                    </td>
                    <td className={cell}>{c.brier.toFixed(4)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Why HGB */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-semibold">
            Selection criterion: {ev.selection_metric}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            Candidates were ranked on held-out{" "}
            <b className="text-white/80">log loss</b>, not accuracy. The product
            surfaces a probability rather than a hard class label, so calibration
            matters more than the argmax — a model can be right about the winner
            while being badly overconfident about the margin. Brier score is
            reported alongside as a second proper scoring rule.
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-semibold">
            Why gradient-boosted trees won
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            The regularised linear baseline (
            <code className="text-white/70">LogisticRegression</code> fitted on{" "}
            <code className="text-white/70">StandardScaler</code>-normalised
            features, as a <code className="text-white/70">Pipeline</code>)
            assumes the log-odds are additive in each differential. The boosted
            trees fit the held-out set materially better, so that additivity
            assumption plausibly fails here.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-white/45">
            <b className="text-white/60">Why it fails is interpretation, not
            measurement.</b>{" "}
            This page reports no feature attribution, so treat what follows as a
            hypothesis: a speed advantage may only pay off conditional on the type
            multiplier, and stat gaps may saturate once one side can already win
            in a single hit. Confirming that would need permutation importance or
            partial-dependence plots, which are not computed here.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            What is not in doubt is the capability gap: {model.estimator} can
            represent interactions and threshold effects of that kind natively via
            histogram-binned split finding, needs no feature scaling, and trains
            in seconds at this row count.
            {best && baseline && (
              <>
                {" "}
                It cut held-out log loss from{" "}
                <span className="font-mono text-white/75">
                  {baseline.log_loss.toFixed(4)}
                </span>{" "}
                to{" "}
                <span className="font-mono" style={{ color: DUSTY_PALE }}>
                  {best.log_loss.toFixed(4)}
                </span>{" "}
                (
                {Math.round(
                  (1 - best.log_loss / baseline.log_loss) * 100,
                )}
                % reduction).
              </>
            )}
          </p>
        </div>
      </div>

      {/* Model card */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
        {[
          `${model.library} ${model.library_version}`,
          model.estimator,
          `${model.n_features} engineered features`,
          `${model.simulated_battles.toLocaleString()} simulated battles`,
        ].map((chip) => (
          <span
            key={chip}
            className="rounded-full border border-white/12 bg-black/30 px-3 py-1 text-white/60"
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Home() {
  const [list, setList] = useState<Pokemon[]>([]);
  const [aId, setAId] = useState<number | null>(null);
  const [bId, setBId] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<Prediction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  // Deliberately not reset by resetResult(): once opened, the panel stays open
  // across subsequent predictions.
  const [showMethodology, setShowMethodology] = useState(false);

  const byId = useMemo(() => {
    const m = new Map<number, Pokemon>();
    list.forEach((p) => m.set(p.id, p));
    return m;
  }, [list]);

  useEffect(() => {
    fetch(`${API_BASE}/api/pokemon`)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to load Pokémon (${r.status})`);
        return r.json();
      })
      .then((data: Pokemon[]) => {
        setList(data);
        setAId(6); // Charizard
        setBId(9); // Blastoise
      })
      .catch((e) => setError(String(e.message ?? e)));

    // Model card is static; failure here shouldn't block the app.
    fetch(`${API_BASE}/api/model`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ModelInfo | null) => setModelInfo(data))
      .catch(() => setModelInfo(null));
  }, []);

  const resetResult = () => {
    setResult(null);
    setPhase("idle");
  };

  async function predict() {
    if (aId === null || bId === null) return;
    if (aId === bId) {
      setError("Pick two different Pokémon.");
      return;
    }
    setError(null);
    setResult(null);
    setPhase("fighting");
    try {
      // Small dramatic pause so the clash animation is visible.
      const [res] = await Promise.all([
        fetch(`${API_BASE}/api/predict`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ a: aId, b: bId }),
        }),
        new Promise((r) => setTimeout(r, 900)),
      ]);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail ?? "Prediction failed");
      setResult(data as Prediction);
      setPhase("done");
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setPhase("idle");
    }
  }

  const aWins =
    result !== null && result.a.win_probability >= result.b.win_probability;
  const [pctA, pctB] = result
    ? winPercents(result.a.win_probability, result.b.win_probability)
    : [null, null];

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center px-4 py-10">
      <header className="mb-8 text-center">
        <h1
          className="bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl"
          style={{
            backgroundImage: `linear-gradient(100deg, ${STEEL_LIGHT}, ${DUSTY_PALE} 45%, ${DUSTY})`,
          }}
        >
          Pokémon Battle Predictor
        </h1>
        <p className="mt-2 text-sm text-white/55">
          Pick two Pokémon and see each one&apos;s predicted win probability.
        </p>
      </header>

      {error && (
        <div className="mb-4 w-full rounded-lg border border-[#9b5656]/40 bg-[#9b5656]/10 px-4 py-3 text-center text-sm text-[#d8a9a9]">
          {error}
        </div>
      )}

      <div className="grid w-full grid-cols-1 items-start gap-4 sm:grid-cols-[1fr_auto_1fr]">
        <Corner
          side="a"
          poke={aId !== null ? byId.get(aId) : undefined}
          list={list}
          onChange={(id) => {
            setAId(id);
            resetResult();
          }}
          phase={phase}
          pct={pctA}
          isWinner={result !== null && aWins}
        />

        <div className="flex items-center justify-center py-2 sm:pt-40">
          <div
            className={`grid h-14 w-14 place-items-center rounded-full border bg-black/40 text-lg font-semibold tracking-wide ${
              phase === "fighting" ? "vs-clash" : "vs-pulse"
            }`}
            style={{ borderColor: tint(DUSTY_LIGHT, 0.5), color: DUSTY_PALE }}
          >
            VS
          </div>
        </div>

        <Corner
          side="b"
          poke={bId !== null ? byId.get(bId) : undefined}
          list={list}
          onChange={(id) => {
            setBId(id);
            resetResult();
          }}
          phase={phase}
          pct={pctB}
          isWinner={result !== null && !aWins}
        />
      </div>

      <button
        onClick={predict}
        disabled={phase === "fighting" || aId === null || bId === null}
        className="mt-8 rounded-full px-10 py-3 text-base font-semibold uppercase tracking-widest text-white shadow-lg transition-transform hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-50"
        style={{
          backgroundImage: `linear-gradient(100deg, ${STEEL}, ${DUSTY})`,
          border: `1px solid ${tint(DUSTY_PALE, 0.25)}`,
        }}
      >
        {phase === "fighting" ? "Battling…" : "Predict Battle"}
      </button>

      {result && (
        <p className="fade-up mt-6 text-center text-lg">
          <span className="font-semibold" style={{ color: DUSTY_PALE }}>
            {cap((aWins ? result.a : result.b).name)}
          </span>{" "}
          is favoured with a{" "}
          <span className="font-bold">{(aWins ? pctA : pctB)?.label}</span>{" "}
          win chance.
        </p>
      )}

      {modelInfo && (
        <button
          onClick={() => setShowMethodology((v) => !v)}
          aria-expanded={showMethodology}
          aria-controls="methodology-panel"
          className="mt-8 flex items-center gap-2 rounded-full border bg-transparent px-6 py-2 text-sm font-medium transition-colors hover:bg-white/5"
          style={{
            borderColor: tint(DUSTY_LIGHT, 0.4),
            color: DUSTY_PALE,
          }}
        >
          {showMethodology ? "Hide Methodology" : "See Methodology"}
          <span
            aria-hidden
            className="transition-transform duration-200"
            style={{
              transform: showMethodology ? "rotate(180deg)" : "rotate(0deg)",
            }}
          >
            ▾
          </span>
        </button>
      )}

      {showMethodology && (
        <div id="methodology-panel" className="fade-up w-full">
          {result && (
            <Explainer
              explain={result.explain}
              aName={result.a.name}
              bName={result.b.name}
            />
          )}

          {modelInfo && (
            <section className="mt-8 w-full rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <Methodology model={modelInfo} />
            </section>
          )}
        </div>
      )}

      <footer className="mt-auto pt-10 text-center text-xs text-white/40">
        Trained on simulated Gen-1 battles, not observed competitive play — the
        model is calibrated to the simulator, so treat it as a demonstration
        rather than a ladder tool.
      </footer>
    </main>
  );
}
