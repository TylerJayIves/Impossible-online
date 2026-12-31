import React, { useEffect, useState } from "react";
import { sfx } from "../lib/sound";
import { Avatar, Stamp, Timer, money } from "./common";
import { FlagButton, FlagReasons, useFlagMenu } from "./Flag";

const STATUS_LABEL = {
  playing: { text: "Hunting", cls: "text-neon-cyan" },
  banked: { text: "Banked", cls: "text-neon-gold" },
  perfect: { text: "PERFECT", cls: "text-neon-lime" },
  bust: { text: "BUST", cls: "text-neon-pink" },
};

const ANSWER_BONUS = 200;

/**
 * The Grid is a two-part question:
 *   grid_play   - only the first half is shown; hunt the impossible tiles
 *   grid_ask    - the second half is revealed; pick the one correct tile
 *   grid_reveal - everything is revealed
 */
export default function GridStage({ state, game, me }) {
  const { grid, phase, players, reveal } = state;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const flagMenu = useFlagMenu(state);
  const isPlay = phase === "grid_play";
  const isAsk = phase === "grid_ask";
  const isReveal = phase === "grid_reveal";

  useEffect(() => {
    setError(null);
    if (isAsk) sfx.sting();
  }, [isAsk]);

  if (!grid) return null;

  const mine = grid.mine;
  const canHunt = isPlay && mine && mine.status === "playing" && !busy;
  const canAnswer = isAsk && mine && mine.answer === null && !busy;
  const inGrid = players.filter((p) => p.status === "playing" && p.grid);

  const knownImpossible = (t) => t.picked && t.impossible === true;

  const onTile = async (i) => {
    const t = grid.tiles[i];
    setError(null);
    if (canHunt && !t.picked) {
      setBusy(true);
      sfx.click();
      const res = await game.send("gridPick", { index: i });
      setBusy(false);
      if (res.ok) res.impossible ? sfx.cash() : sfx.impossible();
      else setError(res.error);
    } else if (canAnswer && !knownImpossible(t)) {
      setBusy(true);
      sfx.lock();
      const res = await game.send("gridAnswer", { index: i });
      setBusy(false);
      if (res.error) setError(res.error);
    }
  };

  const bank = async () => {
    setBusy(true);
    await game.send("gridBank");
    setBusy(false);
    sfx.cash();
  };

  let banner = null;
  if (isPlay) {
    if (!mine) banner = "You're in the audience: make your grid call above, then watch the contestants hunt.";
    else if (mine.status === "bust") banner = "Bust! That one was possible. You've lost this grid's haul, but you can still win the bonus in part two.";
    else if (mine.status === "banked") banner = `Banked ${money(mine.found * 100)}. Get ready for the rest of the question…`;
    else if (mine.status === "perfect") banner = "Perfect grid! +250 bonus. Get ready for the rest of the question…";
  } else if (isAsk) {
    if (!mine) banner = "Watch the contestants pick their answer!";
    else if (mine.answer !== null) {
      const answered = inGrid.filter((p) => p.answered).length;
      banner = `Locked in: ${grid.tiles[mine.answer].text}. Waiting for the others… (${answered}/${inGrid.length})`;
    }
  }
  const myReveal = isReveal && me ? reveal?.grid?.[me.id] : null;

  const tileClass = (t) => {
    const mineAnswer = t.answeredByMe;
    if (isReveal) {
      if (t.correct) return "border-neon-gold bg-neon-gold/25 shadow-[0_0_24px_rgba(255,210,63,.45)]";
      if (t.impossible) return `border-neon-pink/70 bg-neon-pink/15 ${t.picked ? "" : "opacity-80"}`;
      return `border-neon-lime/40 bg-neon-lime/10 ${t.picked ? "animate-shake" : "opacity-80"}`;
    }
    if (isAsk) {
      if (knownImpossible(t)) return "border-neon-pink/30 bg-neon-pink/10 opacity-40";
      if (mineAnswer) return "border-neon-gold bg-neon-gold/20 ring-4 ring-neon-gold/30";
      if (!canAnswer) return "border-white/5 bg-stage-800/60";
      return "border-white/10 bg-stage-800 hover:border-neon-gold hover:bg-stage-700 hover:-translate-y-0.5";
    }
    if (t.picked && t.impossible) return "border-neon-pink bg-neon-pink/25 shadow-[0_0_18px_rgba(255,46,136,.35)]";
    if (t.picked) return "border-neon-red bg-neon-red/30 animate-shake";
    if (!canHunt) return "border-white/5 bg-stage-800/60";
    return "border-white/10 bg-stage-800 hover:border-neon-pink hover:bg-stage-700 hover:-translate-y-0.5";
  };

  return (
    <div className="panel p-4 sm:p-8 animate-fadeIn">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold uppercase tracking-widest sm:mb-4 sm:text-sm">
        <span className="text-neon-gold">
          Round 2 · The Grid · {isPlay ? "Part 1: Find the impossible" : isAsk ? "Part 2: Find the answer" : "Results"}
        </span>
        <span className="flex items-center gap-2 text-white/50">
          Grid {state.progress.gridIndex} of {state.progress.gridTotal}
          <FlagButton state={state} open={flagMenu.open} onOpen={flagMenu.toggle} />
        </span>
      </div>
      {flagMenu.open && <FlagReasons state={state} game={game} onDone={flagMenu.close} />}
      {!isReveal && (
        <Timer
          endsAt={state.phaseEndsAt}
          duration={state.phaseDuration}
          now={game.now}
          pausedLeft={state.paused ? state.pausedRemaining : null}
          tick={canHunt || canAnswer}
        />
      )}

      <div className="my-3 text-center sm:my-5">
        <h2 className="text-xl font-extrabold leading-snug sm:text-4xl">
          {grid.lead}
          {grid.ask && (
            <span key={grid.ask} className="block text-neon-cyan animate-fadeIn">
              {grid.ask}
            </span>
          )}
        </h2>
        {/* Phones get a one-line version so the whole grid fits on screen; the full rules are in How to play. */}
        {isPlay && (
          <p className="mt-2 text-sm text-white/70 sm:hidden">
            Tap the <b className="text-neon-pink">{grid.impossibleCount} impossible</b> answers · <b className="text-neon-gold">£100</b> each · a possible
            one busts you
          </p>
        )}
        {isAsk && (
          <p className="mt-2 text-sm text-white/70 sm:hidden">
            Pick the <b className="text-neon-gold">one right answer</b> for +{ANSWER_BONUS} and {money(ANSWER_BONUS)}
          </p>
        )}
        {isPlay && (
          <p className="mt-3 hidden text-white/70 sm:block">
            Find the <b className="text-neon-pink">{grid.impossibleCount} impossible</b> answers: the ones that could never finish
            this question. Each is worth <b className="text-neon-gold">£100</b>. Hit a possible one and you <b>bust</b>.
          </p>
        )}
        {isAsk && (
          <p className="mt-3 hidden text-white/70 sm:block">
            Now pick the <b className="text-neon-gold">one correct answer</b> for +{ANSWER_BONUS} points and{" "}
            <b className="text-neon-gold">{money(ANSWER_BONUS)}</b> to the pot. Watch out for impossible answers you didn't find!
          </p>
        )}
      </div>

      <div className="mx-auto grid max-w-3xl grid-cols-3 gap-2 sm:gap-3">
        {grid.tiles.map((t, i) => {
          const clickable = (canHunt && !t.picked) || (canAnswer && !knownImpossible(t));
          return (
            <button
              key={t.text}
              data-play="tile"
              data-mine={t.picked || t.answeredByMe || undefined}
              onClick={() => onTile(i)}
              disabled={!clickable}
              className={`relative flex min-h-[3.75rem] flex-col items-center justify-center rounded-xl border-2 p-1.5 text-center text-[13px] font-bold leading-tight transition sm:aspect-[16/9] sm:min-h-0 sm:rounded-2xl sm:p-2 sm:text-lg disabled:cursor-default ${tileClass(t)}`}
            >
              <span>{t.text}</span>
              {isReveal && t.why && <span className="mt-1 text-[10px] font-medium leading-tight text-white/70 sm:text-xs">{t.why}</span>}
              {t.picked && t.impossible !== null && !isReveal && (
                <span className="absolute -right-1 -top-2 sm:right-1 sm:top-1">
                  {t.impossible ? <Stamp>!</Stamp> : <Stamp tone="gold">Bust</Stamp>}
                </span>
              )}
              {isReveal && t.correct && (
                <span className="absolute -right-1 -top-2 sm:right-1 sm:top-1">
                  <Stamp tone="gold">Correct</Stamp>
                </span>
              )}
              {isReveal && !t.correct && !t.impossible && (
                <span className="absolute bottom-1 right-2 text-[10px] font-bold uppercase text-neon-lime/70">possible</span>
              )}
              {t.answeredByMe && (isAsk || isReveal) && (
                <span className="absolute bottom-1 left-2 text-[10px] font-bold uppercase text-neon-gold">your answer</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sticky on phones, so Bank is always within reach. */}
      {mine && isPlay && (
        <div className="sticky bottom-2 z-20 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-stage-900/95 p-3 shadow-xl backdrop-blur sm:static sm:mt-5 sm:border-0 sm:bg-white/5 sm:p-4 sm:shadow-none">
          <div>
            <div className="label">Found</div>
            <div className="font-display text-xl sm:text-2xl">
              <span className="text-neon-pink">{mine.found}</span>
              <span className="text-white/40"> / {grid.impossibleCount}</span>
              <span className="ml-3 text-neon-gold">{money(mine.found * 100)}</span>
            </div>
          </div>
          {mine.status === "playing" && (
            <button data-play="bank" className="btn-gold px-4 py-2.5 text-base sm:px-5 sm:py-3 sm:text-lg" onClick={bank} disabled={busy}>
              Bank {money(mine.found * 100)}
            </button>
          )}
        </div>
      )}
      {banner && <p className="mt-4 rounded-2xl bg-white/5 px-4 py-3 text-center font-bold">{banner}</p>}
      {error && <p className="mt-3 text-center text-neon-red">{error}</p>}
      {myReveal && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2 animate-pop">
          <p
            className={`rounded-2xl px-4 py-3 text-center font-bold ${
              myReveal.status === "bust" ? "bg-neon-pink/15 text-neon-pink" : "bg-neon-lime/15 text-neon-lime"
            }`}
          >
            {myReveal.status === "bust"
              ? "Part 1: bust, nothing banked"
              : `Part 1: ${myReveal.found} found · ${money(myReveal.found * 100)} to the pot`}
          </p>
          <p
            className={`rounded-2xl px-4 py-3 text-center font-bold ${
              myReveal.answeredCorrectly ? "bg-neon-gold/20 text-neon-gold" : "bg-white/10 text-white/70"
            }`}
          >
            {myReveal.answeredCorrectly
              ? `Part 2: correct! +${ANSWER_BONUS} and ${money(ANSWER_BONUS)}`
              : myReveal.answer === null
              ? "Part 2: no answer"
              : `Part 2: it was ${reveal.correct}`}
          </p>
        </div>
      )}

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {inGrid.map((p) => {
          const s = STATUS_LABEL[p.grid.status] || STATUS_LABEL.playing;
          const result = isReveal ? reveal?.grid?.[p.id] : null;
          return (
            <div key={p.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
              <Avatar player={p} size="sm" />
              <span className="flex-1 truncate font-medium">{p.name}</span>
              <span className="font-display text-sm text-white/70">{p.grid.found} found</span>
              {isAsk ? (
                <span className={`w-20 text-right text-xs font-bold uppercase ${p.answered ? "text-neon-lime" : "text-white/40"}`}>
                  {p.answered ? "Answered" : "Thinking…"}
                </span>
              ) : isReveal ? (
                <span className={`w-20 text-right text-xs font-bold uppercase ${result?.answeredCorrectly ? "text-neon-gold" : "text-white/40"}`}>
                  {result?.answeredCorrectly ? "Correct" : s.text}
                </span>
              ) : (
                <span className={`w-20 text-right text-xs font-bold uppercase ${s.cls}`}>{s.text}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
