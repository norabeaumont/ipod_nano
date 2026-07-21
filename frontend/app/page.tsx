"use client";

import { useEffect, useMemo, useState } from "react";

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
type Prediction = { a: Side; b: Side };

const TYPE_COLORS: Record<string, string> = {
  normal: "#A8A77A", fire: "#EE8130", water: "#6390F0", electric: "#F7D02C",
  grass: "#7AC74C", ice: "#96D9D6", fighting: "#C22E28", poison: "#A33EA1",
  ground: "#E2BF65", flying: "#A98FF3", psychic: "#F95587", bug: "#A6B91A",
  rock: "#B6A136", ghost: "#735797", dragon: "#6F35FC", dark: "#705746",
  steel: "#B7B7CE", fairy: "#D685AD",
};

const spriteUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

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
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={poke.id}
            src={spriteUrl(poke.id)}
            alt={poke.name}
            width={192}
            height={192}
            className={`h-full w-full object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)] ${
              phase === "fighting" ? "sprite-fighting" : "sprite-idle"
            }`}
          />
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

      <select
        aria-label={`Choose ${side === "a" ? "red" : "blue"} corner Pokemon`}
        value={poke?.id ?? ""}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full cursor-pointer rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-white/40"
      >
        {list.map((p) => (
          <option key={p.id} value={p.id} className="bg-slate-900">
            #{p.id} {cap(p.name)}
          </option>
        ))}
      </select>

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

      <div className="grid w-full grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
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

        <div className="flex items-center justify-center py-2">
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

      <footer className="mt-auto pt-10 text-center text-xs text-white/40">
        Predictions from a model trained on simulated Gen-1 battles. For fun, not
        competitive accuracy.
      </footer>
    </main>
  );
}
