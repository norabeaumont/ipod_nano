"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// In dev the Next server runs on :3000 and the API on :8000. When the built site
// is served by FastAPI it is same-origin, so the base is empty (relative /api).
const API_BASE =
  typeof window !== "undefined" && window.location.port === "3000"
    ? "http://localhost:8000"
    : "";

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
type Explain = {
  features: Feature[];
  math: {
    model_raw_a_vs_b: number;
    model_raw_b_beats_a: number;
    symmetric_average: number;
  };
  model: {
    library: string;
    library_version: string;
    estimator: string;
    method: string;
    held_out_accuracy: number;
    pokemon_count: number;
    training_pairs: number;
    sims_per_pair: number;
    simulated_battles: number;
  };
};
type Prediction = { a: Side; b: Side; explain: Explain };

const TYPE_COLORS: Record<string, string> = {
  normal: "#A8A77A", fire: "#EE8130", water: "#6390F0", electric: "#F7D02C",
  grass: "#7AC74C", ice: "#96D9D6", fighting: "#C22E28", poison: "#A33EA1",
  ground: "#E2BF65", flying: "#A98FF3", psychic: "#F95587", bug: "#A6B91A",
  rock: "#B6A136", ghost: "#735797", dragon: "#6F35FC", dark: "#705746",
  steel: "#B7B7CE", fairy: "#D685AD",
};

// Large official artwork first; on failure fall back to the tiny default sprite.
const artworkUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
const smallSpriteUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function TypeBadge({ type }: { type: string }) {
  return (
    <span
      className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white/95 shadow"
      style={{ backgroundColor: TYPE_COLORS[type] ?? "#777" }}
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

function Corner({
  side,
  poke,
  list,
  onChange,
  phase,
  prob,
  isWinner,
}: {
  side: "a" | "b";
  poke: Pokemon | undefined;
  list: Pokemon[];
  onChange: (id: number) => void;
  phase: Phase;
  prob: number | null;
  isWinner: boolean;
}) {
  const cornerClass = side === "a" ? "corner-a" : "corner-b";
  const accent = side === "a" ? "#ef4444" : "#3b82f6";
  const pct = prob === null ? null : Math.round(prob * 1000) / 10;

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
        {side === "a" ? "Red Corner" : "Blue Corner"}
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
        label={`Search ${side === "a" ? "red" : "blue"} corner Pokemon`}
      />

      {pct !== null && (
        <div className="fade-up w-full">
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-xs uppercase tracking-wide text-white/70">
              Win chance
            </span>
            <span className="text-2xl font-black" style={{ color: accent }}>
              {pct}%
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-black/40">
            <div
              className="prob-fill h-full rounded-full"
              style={{ width: `${pct}%`, backgroundColor: accent }}
            />
          </div>
          {isWinner && (
            <div className="mt-2 text-center text-sm font-bold text-yellow-300">
              ★ Favored to win
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

function typeNote(mult: number): string {
  if (mult === 0) return "no effect (0×)";
  if (mult >= 4) return "doubly super-effective (4×)";
  if (mult >= 2) return "super-effective (2×)";
  if (mult <= 0.25) return "barely effective (0.25×)";
  if (mult < 1) return "not very effective (0.5×)";
  return "normal damage (1×)";
}

/** Colored chip showing which Pokemon a stat difference favors. */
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
      <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs text-white/70">
        even
      </span>
    );
  }
  const favorsA = value > 0;
  return (
    <span
      className="rounded-md px-2 py-0.5 text-xs font-semibold"
      style={{
        backgroundColor: favorsA ? "rgba(239,68,68,0.18)" : "rgba(59,130,246,0.18)",
        color: favorsA ? "#fca5a5" : "#93c5fd",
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
      title: "Collect the data",
      body: `Pull all ${model.pokemon_count} Gen-1 Pokemon and their stats from PokeAPI.`,
      tag: "collect.py · requests",
    },
    {
      n: 2,
      title: "Simulate battles",
      body: `Play ${model.sims_per_pair.toLocaleString()} quick battles for every pair (${model.simulated_battles.toLocaleString()} battles total) to learn who tends to win.`,
      tag: "simulate.py · numpy",
    },
    {
      n: 3,
      title: "Train the model",
      body: `Feed those results to a machine-learning model so it learns the patterns.`,
      tag: `train.py · ${model.library}`,
    },
    {
      n: 4,
      title: "Predict this matchup",
      body: `Build the 9 numbers below for your two Pokemon and ask the trained model.`,
      tag: "predictor.py",
    },
  ];

  return (
    <section className="fade-up mt-10 w-full rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="text-center text-xl font-black tracking-tight">
        How this prediction was made
      </h2>
      <p className="mx-auto mt-1 max-w-xl text-center text-sm text-white/55">
        No magic — the model learned from millions of simulated battles, then
        scored this matchup on 9 simple numbers.
      </p>

      {/* Pipeline */}
      <ol className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s) => (
          <li
            key={s.n}
            className="rounded-xl border border-white/10 bg-black/20 p-4"
          >
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-yellow-300/90 text-sm font-black text-black">
                {s.n}
              </span>
              <span className="font-bold">{s.title}</span>
            </div>
            <p className="mt-2 text-sm text-white/65">{s.body}</p>
            <code className="mt-2 block text-[11px] text-white/40">{s.tag}</code>
          </li>
        ))}
      </ol>

      {/* The 9 inputs */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-3 font-bold">
            The 9 numbers for this matchup{" "}
            <span className="font-normal text-white/45">
              (what the model looked at)
            </span>
          </h3>
          <ul className="space-y-1.5">
            {stats.map((f) => (
              <li
                key={f.name}
                className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2"
              >
                <div>
                  <div className="text-sm">{f.label}</div>
                  <div className="text-xs text-white/45">
                    {cap(aName)} {f.a} vs {cap(bName)} {f.b}
                  </div>
                </div>
                <FavorChip value={f.value} aName={cap(aName)} bName={cap(bName)} />
              </li>
            ))}
            <li className="rounded-lg bg-black/20 px-3 py-2">
              <div className="text-sm">Type matchup</div>
              <div className="mt-1 text-xs text-white/60">
                <span className="text-red-300">{cap(aName)}</span>&apos;s best hit:{" "}
                {typeNote(typeA)}
                <br />
                <span className="text-blue-300">{cap(bName)}</span>&apos;s best hit:{" "}
                {typeNote(typeB)}
              </div>
            </li>
          </ul>
        </div>

        {/* The math */}
        <div>
          <h3 className="mb-3 font-bold">Turning those into a percentage</h3>
          <ol className="space-y-2 text-sm">
            <li className="rounded-lg bg-black/20 px-3 py-2">
              The model reads all 9 numbers at once —{" "}
              <code className="break-all text-white/70">
                {model.estimator}.{model.method}()
              </code>{" "}
              from {model.library}.
            </li>
            <li className="rounded-lg bg-black/20 px-3 py-2">
              Run it one way ({cap(aName)} vs {cap(bName)}) →{" "}
              <b>{cap(aName)} wins {pct(math.model_raw_a_vs_b)}</b>.
            </li>
            <li className="rounded-lg bg-black/20 px-3 py-2">
              Run it the other way ({cap(bName)} vs {cap(aName)}) →{" "}
              <b>{cap(bName)} wins {pct(math.model_raw_b_beats_a)}</b>.
            </li>
            <li className="rounded-lg border border-yellow-300/30 bg-yellow-300/10 px-3 py-2">
              Average the two so they add up to 100% →{" "}
              <b className="text-yellow-200">
                {cap(aName)} wins {pct(math.symmetric_average)}
              </b>
              .
            </li>
          </ol>
        </div>
      </div>

      {/* Model card */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
        {[
          `${model.library} ${model.library_version}`,
          model.estimator,
          `${pct(model.held_out_accuracy)} accurate on held-out battles`,
          `trained on ${model.simulated_battles.toLocaleString()} simulated battles`,
        ].map((chip) => (
          <span
            key={chip}
            className="rounded-full border border-white/15 bg-black/30 px-3 py-1 text-white/70"
          >
            {chip}
          </span>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const [list, setList] = useState<Pokemon[]>([]);
  const [aId, setAId] = useState<number | null>(null);
  const [bId, setBId] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<Prediction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => {
    const m = new Map<number, Pokemon>();
    list.forEach((p) => m.set(p.id, p));
    return m;
  }, [list]);

  useEffect(() => {
    fetch(`${API_BASE}/api/pokemon`)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to load Pokemon (${r.status})`);
        return r.json();
      })
      .then((data: Pokemon[]) => {
        setList(data);
        setAId(6); // Charizard
        setBId(9); // Blastoise
      })
      .catch((e) => setError(String(e.message ?? e)));
  }, []);

  const resetResult = () => {
    setResult(null);
    setPhase("idle");
  };

  async function predict() {
    if (aId === null || bId === null) return;
    if (aId === bId) {
      setError("Pick two different Pokemon.");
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

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center px-4 py-10">
      <header className="mb-8 text-center">
        <h1 className="bg-gradient-to-r from-red-400 via-yellow-300 to-blue-400 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-5xl">
          Pokemon Battle Predictor
        </h1>
        <p className="mt-2 text-sm text-white/60">
          Pick two Pokemon and see each one&apos;s predicted win probability.
        </p>
      </header>

      {error && (
        <div className="mb-4 w-full rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-center text-sm text-red-200">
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
          prob={result ? result.a.win_probability : null}
          isWinner={result !== null && aWins}
        />

        <div className="flex items-center justify-center py-2 sm:pt-40">
          <div
            className={`grid h-16 w-16 place-items-center rounded-full border-2 border-yellow-300/70 bg-black/40 text-2xl font-black text-yellow-300 ${
              phase === "fighting" ? "vs-clash" : "vs-pulse"
            }`}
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
          prob={result ? result.b.win_probability : null}
          isWinner={result !== null && !aWins}
        />
      </div>

      <button
        onClick={predict}
        disabled={phase === "fighting" || aId === null || bId === null}
        className="mt-8 rounded-full bg-gradient-to-r from-red-500 to-blue-500 px-10 py-3 text-lg font-extrabold uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {phase === "fighting" ? "Battling…" : "Predict Battle"}
      </button>

      {result && (
        <p className="fade-up mt-6 text-center text-lg">
          <span className="font-bold text-yellow-300">
            {cap((aWins ? result.a : result.b).name)}
          </span>{" "}
          is favored with a{" "}
          <span className="font-bold">
            {Math.round(
              Math.max(result.a.win_probability, result.b.win_probability) * 1000,
            ) / 10}
            %
          </span>{" "}
          win chance.
        </p>
      )}

      {result && (
        <Explainer
          explain={result.explain}
          aName={result.a.name}
          bName={result.b.name}
        />
      )}

      <footer className="mt-auto pt-10 text-center text-xs text-white/40">
        Predictions from a model trained on simulated Gen-1 battles. For fun, not
        competitive accuracy.
      </footer>
    </main>
  );
}
