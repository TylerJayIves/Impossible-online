import React, { useState } from "react";
import { sfx } from "../lib/sound";
import { Avatar, Stamp, Timer, money } from "./common";

const STATUS_LABEL = {
  playing: { text: "Playing", cls: "text-neon-cyan" },
  banked: { text: "Banked", cls: "text-neon-gold" },
  perfect: { text: "PERFECT", cls: "text-neon-lime" },
  bust: { text: "BUST", cls: "text-neon-pink" },
};

export default function GridStage({ state, game, me }) {
  const { grid, phase, players, reveal } = state;
  const [busy, setBusy] = useState(false);
  const isReveal = phase === "grid_reveal";
  if (!grid) return null;

  const mine = grid.mine;
  const canPick = !isReveal && !state.paused && mine && mine.status === "playing" && !busy;
  const inGrid = players.filter((p) => p.status === "playing" && p.grid);

  const pick = async (i) => {
    if (!canPick || grid.tiles[i].picked) return;
    setBusy(true);
    sfx.click();
    const res = await game.send("gridPick", { index: i });
    setBusy(false);
    if (res.ok) res.impossible ? sfx.cash() : sfx.impossible();
  };

  const bank = async () => {
    setBusy(true);
    await game.send("gridBank");
    setBusy(false);
    sfx.cash();
  };

  let banner = null;
  if (!isReveal) {
    if (!mine) banner = me?.status === "spectator" ? "👀 Watching from the audience" : "You're out, but watch the grid!";
    else if (mine.status === "bust") banner = "💥 BUST! You picked a possible answer and lost this grid's haul.";
    else if (mine.status === "banked") banner = `💰 Banked ${money(mine.found * 100)}. Waiting for the others…`;
    else if (mine.status === "perfect") banner = "🔥 PERFECT GRID! +250 bonus!";
  }
  const myReveal = isReveal && me ? reveal?.grid?.[me.id] : null;

  return (
    <div className="panel p-5 sm:p-8 animate-fadeIn">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm font-bold uppercase tracking-widest">
        <span className="text-neon-gold">Round 2 · The Grid</span>
        <span className="text-white/50">
          Grid {state.progress.gridIndex} of {state.progress.gridTotal}
        </span>
      </div>
      {!isReveal && <Timer endsAt={state.phaseEndsAt} duration={state.phaseDuration} now={game.now} pausedLeft={state.paused ? state.pausedRemaining : null} tick={canPick} />}

      <div className="my-5 text-center">
        <div className="label mb-1">Category</div>
        <h2 className="text-2xl font-extrabold sm:text-4xl">{grid.category}</h2>
        <p className="mt-2 text-white/70">
          Find the <b className="text-neon-pink">{grid.impossibleCount} impossible</b> answers: the ones that{" "}
          <b>don't</b> fit.
        </p>
      </div>

      <div className="mx-auto grid max-w-3xl grid-cols-3 gap-2 sm:gap-3">
        {grid.tiles.map((t, i) => {
          const known = t.impossible !== null;
          let cls = "border-white/10 bg-stage-800 hover:border-neon-gold hover:bg-stage-700 hover:-translate-y-0.5";
          if (known && t.impossible) cls = "border-neon-pink bg-neon-pink/25 shadow-[0_0_18px_rgba(255,46,136,.35)]";
          else if (known && !t.impossible) cls = t.picked ? "border-neon-red bg-neon-red/30 animate-shake" : "border-neon-lime/40 bg-neon-lime/10";
          else if (!canPick) cls = "border-white/5 bg-stage-800/60";
          if (isReveal && !t.picked) cls += " opacity-80";
          return (
            <button
              key={t.text}
              onClick={() => pick(i)}
              disabled={!canPick || t.picked}
              className={`relative flex aspect-[4/3] items-center justify-center rounded-2xl border-2 p-2 text-center text-sm font-bold leading-tight transition sm:aspect-[16/9] sm:text-lg disabled:cursor-default ${cls}`}
            >
              <span>{t.text}</span>
              {known && t.picked && (
                <span className="absolute -right-1 -top-2 sm:right-1 sm:top-1">
                  {t.impossible ? <Stamp>!</Stamp> : <Stamp tone="gold">✗</Stamp>}
                </span>
              )}
              {isReveal && !t.picked && (
                <span className={`absolute bottom-1 right-2 text-[10px] font-bold uppercase ${t.impossible ? "text-neon-pink" : "text-neon-lime/70"}`}>
                  {t.impossible ? "impossible" : "possible"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {mine && !isReveal && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/5 p-4">
          <div>
            <div className="label">Found</div>
            <div className="font-display text-2xl">
              <span className="text-neon-pink">{mine.found}</span>
              <span className="text-white/40"> / {grid.impossibleCount}</span>
              <span className="ml-3 text-neon-gold">{money(mine.found * 100)}</span>
            </div>
          </div>
          {mine.status === "playing" && (
            <button className="btn-gold text-lg" onClick={bank} disabled={busy}>
              💰 Bank {money(mine.found * 100)}
            </button>
          )}
        </div>
      )}
      {banner && <p className="mt-4 rounded-2xl bg-white/5 px-4 py-3 text-center font-bold">{banner}</p>}
      {myReveal && (
        <p
          className={`mt-4 rounded-2xl px-4 py-3 text-center text-lg font-bold animate-pop ${
            myReveal.status === "bust" ? "bg-neon-pink/15 text-neon-pink" : "bg-neon-lime/15 text-neon-lime"
          }`}
        >
          {myReveal.status === "bust" ? "💥 Bust: nothing from this grid." : `+${myReveal.delta} points · ${money(myReveal.found * 100)} to the pot`}
        </p>
      )}

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {inGrid.map((p) => {
          const s = STATUS_LABEL[p.grid.status] || STATUS_LABEL.playing;
          return (
            <div key={p.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
              <Avatar player={p} size="sm" />
              <span className="flex-1 truncate font-medium">{p.name}</span>
              <span className="font-display text-sm text-white/70">{p.grid.found} found</span>
              <span className={`w-20 text-right text-xs font-bold uppercase ${s.cls}`}>{s.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
