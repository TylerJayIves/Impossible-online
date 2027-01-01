import React, { useState } from "react";
import { sfx } from "../lib/sound";
import { Avatar, Tag } from "./common";

const POINTS = { gridCall: 100, jackpotCall: 100 };

function PickButton({ player, selected, disabled, onClick, extra }) {
  return (
    <button
      data-play="predict"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`flex min-w-0 items-center gap-2 rounded-xl border-2 px-2 py-1.5 text-left text-sm font-bold transition sm:px-3 sm:py-2 disabled:cursor-default ${
        selected ? "border-neon-gold bg-neon-gold/15 text-white" : "border-white/10 bg-white/5 text-white/80 hover:border-neon-cyan disabled:hover:border-white/10"
      }`}
    >
      <Avatar player={player} size="sm" />
      <span className="min-w-0 flex-1 truncate">{player.name}</span>
      {extra}
    </button>
  );
}

function Result({ result, points }) {
  if (!result) return null;
  return result === "won" ? <Tag tone="gold">Called it +{points}</Tag> : <Tag>Missed</Tag>;
}

/**
 * Shown above the stage to anyone in the audience (knocked out, or watching).
 * Audience points have their own leaderboard and never affect the real game.
 */
export function AudienceCards({ state, game }) {
  const aud = state.audience;
  const [error, setError] = useState(null);
  const [changingPick, setChangingPick] = useState(false);
  if (!aud?.isAudience) return null;

  const contenders = state.players.filter((p) => p.status === "playing");
  const byId = (id) => state.players.find((p) => p.id === id);
  const send = async (event, payload) => {
    setError(null);
    sfx.click();
    const res = await game.send(event, payload);
    if (res.error) setError(res.error);
  };

  const showGridCall = state.phase === "grid_play" || (state.phase.startsWith("grid_") && aud.gridCall);
  const showJackpotCall = state.phase === "jackpot_decision" || ((state.phase === "jackpot_question" || state.phase === "jackpot_reveal") && aud.jackpotCall);
  const champ = byId(aud.champion);

  return (
    <section className="panel border-neon-cyan/30 p-4 sm:mb-4 sm:p-5 animate-fadeIn" aria-label="Audience predictions">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg text-neon-cyan">You're in the audience</h3>
          <p className="text-sm text-white/60">Make your calls and play along. Audience points have their own leaderboard.</p>
        </div>
        <div className="text-right">
          <div className="label">Audience points</div>
          <div className="font-display text-2xl tabular-nums">{aud.points}</div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Who wins the whole game? */}
        <div className="rounded-2xl bg-white/5 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Pick the champion</span>
            {aud.championResult ? (
              <Result result={aud.championResult} points={aud.championValue} />
            ) : (
              <Tag tone="gold">+{aud.champion ? aud.championValue : state.championPickValue}</Tag>
            )}
          </div>
          {aud.canPickChampion && aud.champion && !changingPick ? (
            <div className="flex items-center justify-between gap-2 text-sm text-white/70">
              <span>
                Your pick: <b className="text-white">{champ?.name}</b>
              </span>
              <button className="text-xs font-bold uppercase tracking-wider text-neon-cyan hover:underline" onClick={() => setChangingPick(true)}>
                Change
              </button>
            </div>
          ) : aud.canPickChampion ? (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {contenders.map((p) => (
                  <PickButton
                    key={p.id}
                    player={p}
                    selected={aud.champion === p.id}
                    onClick={() => {
                      setChangingPick(false);
                      send("predictChampion", { playerId: p.id });
                    }}
                    extra={state.backing[p.id] ? <span className="text-xs text-white/50">{state.backing[p.id]} backing</span> : null}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-white/50">
                Worth 100 for every rival still in the game when you pick, so early picks pay more. Changing your pick resets its
                value.
              </p>
            </>
          ) : (
            <p className="text-sm text-white/70">
              {champ ? (
                <>
                  Your pick: <b className="text-white">{champ.name}</b>
                </>
              ) : (
                "Picks are closed."
              )}
            </p>
          )}
        </div>

        {/* Grid call */}
        {showGridCall && (
          <div className="rounded-2xl bg-white/5 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-bold">Who finds the most impossible answers?</span>
              {aud.gridResult ? <Result result={aud.gridResult} points={POINTS.gridCall} /> : <Tag tone="gold">+{POINTS.gridCall}</Tag>}
            </div>
            {state.phase === "grid_play" ? (
              <div className="grid grid-cols-2 gap-1.5">
                {contenders
                  .filter((p) => p.grid)
                  .map((p) => (
                    <PickButton key={p.id} player={p} selected={aud.gridCall === p.id} onClick={() => send("predictGrid", { playerId: p.id })} />
                  ))}
              </div>
            ) : (
              <p className="text-sm text-white/70">
                Your call: <b className="text-white">{byId(aud.gridCall)?.name}</b>
              </p>
            )}
          </div>
        )}

        {/* Jackpot call */}
        {showJackpotCall && (
          <div className="rounded-2xl bg-white/5 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-bold">Take the money, or gamble?</span>
              {aud.jackpotResult ? <Result result={aud.jackpotResult} points={POINTS.jackpotCall} /> : <Tag tone="gold">+{POINTS.jackpotCall}</Tag>}
            </div>
            {aud.canJackpotCall ? (
              <div className="grid grid-cols-2 gap-2">
                <button data-play="predict" className="btn-secondary py-2 text-sm" onClick={() => send("predictJackpot", { gamble: false })}>
                  Takes the money
                </button>
                <button data-play="predict" className="btn-secondary py-2 text-sm" onClick={() => send("predictJackpot", { gamble: true })}>
                  Gambles
                </button>
              </div>
            ) : (
              <p className="text-sm text-white/70">
                Your call: <b className="text-white">{aud.jackpotCall === "gamble" ? "Gambles" : "Takes the money"}</b>
              </p>
            )}
          </div>
        )}
      </div>
      {error && <p className="mt-2 text-center text-sm text-neon-red">{error}</p>}
    </section>
  );
}

/** Side panel ranking everyone who has made predictions this game. */
export function AudienceBoard({ state, me }) {
  const list = state.players
    .filter((p) => p.audience || p.predictPoints !== 0)
    .sort((a, b) => b.predictPoints - a.predictPoints);
  if (!list.length) return null;
  return (
    <aside className="panel p-4">
      <h3 className="mb-3 font-display text-lg">Audience</h3>
      <ul className="space-y-1.5">
        {list.map((p) => (
          <li key={p.id} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${p.id === me?.id ? "bg-neon-cyan/10 ring-1 ring-neon-cyan/40" : "bg-white/5"}`}>
            <Avatar player={p} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.name}</span>
            <span className="w-12 text-right font-display text-sm tabular-nums">{p.predictPoints}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
