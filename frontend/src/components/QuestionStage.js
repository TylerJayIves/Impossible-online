import React, { useEffect, useState } from "react";
import { sfx } from "../lib/sound";
import { Avatar, Stamp, Timer, money } from "./common";

const LETTERS = ["A", "B", "C", "D", "E"];

function FinalDuel({ state }) {
  const finalists = state.players.filter((p) => p.status === "playing" || (p.outRound === 3 && p.id !== state.champion));
  const target = state.progress.finalTarget;
  return (
    <div className="mb-5 grid grid-cols-2 gap-3">
      {finalists.slice(0, 2).map((p) => (
        <div
          key={p.id}
          className={`flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2 ${p.status !== "playing" ? "opacity-40 grayscale" : ""}`}
        >
          <Avatar player={p} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold">{p.name}</div>
            <div className="mt-1 flex gap-1">
              {Array.from({ length: target }).map((_, i) => (
                <span
                  key={i}
                  className={`h-3 flex-1 rounded-full ${i < p.finalPoints ? "bg-neon-lime shadow-[0_0_8px_#7dff6b]" : "bg-white/15"}`}
                />
              ))}
            </div>
          </div>
          {p.status !== "playing" && <span className="text-xs font-bold text-neon-pink">OUT</span>}
        </div>
      ))}
    </div>
  );
}

function ResultBanner({ result, kind, state }) {
  if (!result) return null;
  const { result: r, delta } = result;
  const styles = {
    correct: "bg-neon-lime/15 text-neon-lime",
    impossible: "bg-neon-pink/20 text-neon-pink animate-shake",
    wrong: "bg-white/10 text-white/80",
    timeout: "bg-white/10 text-white/70",
    frozen: "bg-neon-cyan/10 text-neon-cyan",
  };
  let text;
  if (kind === "jackpot") {
    text = r === "correct" ? `You won ${money(state.settings.jackpot)}!` : "So close. The jackpot slips away.";
  } else if (r === "correct") text = kind === "final" ? "Correct! One step closer." : `Correct! +${delta}`;
  else if (r === "impossible") {
    if (kind === "final") text = state.reveal.spared ? "Impossible! You both survive… just." : "IMPOSSIBLE! You're out of the final.";
    else text = state.reveal.spared ? "Everyone went impossible! −100, but nobody is frozen." : "IMPOSSIBLE! −100 and frozen for the next question.";
  } else if (r === "wrong") text = "Wrong answer, no points.";
  else if (r === "timeout") text = "Too slow! No answer.";
  else if (r === "frozen") text = "You were frozen for this one.";
  return <div className={`mt-5 rounded-2xl px-4 py-3 text-center text-lg font-bold animate-pop ${styles[r]}`}>{text}</div>;
}

function AudienceResult({ result }) {
  if (!result) return null;
  const text =
    result.result === "correct"
      ? `Audience play-along: correct! +${result.delta}`
      : result.result === "impossible"
      ? `Audience play-along: impossible! ${result.delta}`
      : "Audience play-along: wrong, no points.";
  const cls = result.result === "correct" ? "bg-neon-lime/15 text-neon-lime" : result.result === "impossible" ? "bg-neon-pink/15 text-neon-pink" : "bg-white/10 text-white/70";
  return <div className={`mt-5 rounded-2xl px-4 py-3 text-center text-lg font-bold animate-pop ${cls}`}>{text}</div>;
}

export default function QuestionStage({ state, game, me }) {
  const { phase, question, reveal, players } = state;
  // Knocked-out players and spectators play along from the audience for audience points.
  const aud = state.audience;
  const playingAlong = !!aud?.isAudience;
  const canAnswer = playingAlong ? !!aud.canPlayAlong : state.canAnswer;
  const myAnswer = playingAlong ? aud.answer?.choice || null : state.myAnswer;
  const kind = phase.split("_")[0]; // r1 | final | jackpot
  const isReveal = phase.endsWith("_reveal");
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setPending(null);
    setError(null);
  }, [question?.text]);

  // Keyboard shortcuts: 1/2/3 or A/B/C
  useEffect(() => {
    const onKey = (e) => {
      if (!question || !canAnswer || pending) return;
      const idx = "123".indexOf(e.key) >= 0 ? "123".indexOf(e.key) : "abc".indexOf(e.key.toLowerCase());
      if (idx >= 0 && question.options[idx]) choose(question.options[idx]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!question) return null;

  const choose = async (opt) => {
    if (!canAnswer || pending || myAnswer) return;
    setPending(opt);
    sfx.lock();
    const res = await game.send(playingAlong ? "audienceAnswer" : "answer", { choice: opt });
    if (res.error) {
      setPending(null);
      setError(res.error);
    }
  };

  const selected = myAnswer || pending;
  const champion = players.find((p) => p.id === state.champion);
  const eligible = players.filter((p) =>
    kind === "r1" ? p.status === "playing" && !p.frozen : kind === "final" ? p.status === "playing" : p.id === state.champion
  );
  const answeredCount = eligible.filter((p) => p.answered).length;
  const myResult = isReveal && me ? reveal?.results?.[me.id] : null;

  const heading =
    kind === "r1" ? (
      <>
        <span className="text-neon-cyan">Round 1 · Qualifier</span>
        <span className="text-white/50">
          Question {state.progress.r1Index} of {state.progress.r1Total}
        </span>
      </>
    ) : kind === "final" ? (
      <>
        <span className="text-neon-pink">Round 3 · The Final</span>
        <span className="text-white/50">First to {state.progress.finalTarget}</span>
      </>
    ) : (
      <>
        <span className="text-neon-gold">The Jackpot Question</span>
        <span className="text-white/50">for {money(state.settings.jackpot)}</span>
      </>
    );

  let status = null;
  if (!isReveal) {
    if (playingAlong) {
      status = selected
        ? "Locked in from the audience. Let's see how the contestants do…"
        : `You're in the audience: play along for +50 audience points (an impossible answer costs 50).${
            kind === "jackpot" ? ` ${champion?.name} is going for the jackpot!` : ""
          }`;
    } else if (kind === "jackpot" && me?.id !== state.champion) status = `${champion?.name} is going for the jackpot…`;
    else if (kind === "r1" && me?.frozen) status = "You're FROZEN for this question after picking an impossible answer.";
    else if (selected) status = `Locked in! Waiting for the others… (${answeredCount}/${eligible.length})`;
  }

  return (
    <div className={`panel p-5 sm:p-8 animate-fadeIn ${kind === "jackpot" ? "border-neon-gold/50 shadow-neon-gold/20" : ""}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm font-bold uppercase tracking-widest">{heading}</div>
      {kind === "final" && <FinalDuel state={state} />}
      {!isReveal && <Timer endsAt={state.phaseEndsAt} duration={state.phaseDuration} now={game.now} pausedLeft={state.paused ? state.pausedRemaining : null} tick={canAnswer && !selected} />}

      <h2 key={question.text} className="my-6 text-center text-2xl font-extrabold leading-snug sm:text-4xl animate-fadeIn">
        {question.text}
      </h2>

      <div className="grid gap-3">
        {question.options.map((opt, i) => {
          const isCorrect = isReveal && opt === reveal?.correct;
          const isImpossible = isReveal && opt === reveal?.impossible;
          const isMine = selected === opt;
          const pickers = isReveal ? players.filter((p) => reveal?.results?.[p.id]?.choice === opt) : [];
          let cls = "border-white/10 bg-stage-800 hover:border-neon-cyan hover:bg-stage-700";
          if (isReveal) {
            if (isCorrect) cls = "border-neon-lime bg-neon-lime/20 shadow-[0_0_24px_rgba(125,255,107,.35)]";
            else if (isImpossible) cls = "border-neon-pink bg-neon-pink/20 shadow-[0_0_24px_rgba(255,46,136,.4)]";
            else cls = "border-white/5 bg-white/5 opacity-60";
          } else if (isMine) cls = "border-neon-gold bg-neon-gold/20 ring-4 ring-neon-gold/30";
          else if (!canAnswer || selected) cls = "border-white/5 bg-stage-800/60 opacity-70";

          return (
            <button
              key={opt}
              disabled={!canAnswer || !!selected || isReveal}
              onClick={() => choose(opt)}
              className={`relative flex min-h-[64px] items-center gap-4 rounded-2xl border-2 px-4 py-3 text-left text-lg font-bold transition sm:text-xl disabled:cursor-default ${cls}`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/30 font-display text-base text-white/70">
                {LETTERS[i]}
              </span>
              <span className="flex-1">{opt}</span>
              {isReveal && isImpossible && <Stamp>Impossible</Stamp>}
              {isReveal && isCorrect && <Stamp tone="lime">Correct</Stamp>}
              {pickers.length > 0 && (
                <span className="flex -space-x-2">
                  {pickers.slice(0, 6).map((p) => (
                    <Avatar key={p.id} player={p} size="sm" />
                  ))}
                </span>
              )}
              {!isReveal && isMine && <span className="text-sm text-neon-gold">LOCKED IN</span>}
            </button>
          );
        })}
      </div>

      {isReveal && reveal?.why && (
        <p className="mt-4 rounded-2xl border border-neon-pink/30 bg-neon-pink/10 px-4 py-3 text-center text-white/90 animate-fadeIn">
          <b className="text-neon-pink">Why it's impossible:</b> {reveal.why}
        </p>
      )}
      {status && <p className="mt-5 rounded-2xl bg-white/5 px-4 py-3 text-center font-medium text-white/80">{status}</p>}
      {error && <p className="mt-3 text-center text-neon-red">{error}</p>}
      {isReveal && <ResultBanner result={myResult} kind={kind} state={state} />}
      {isReveal && playingAlong && <AudienceResult result={reveal?.audience?.[me?.id]} />}
      {isReveal && kind === "jackpot" && me?.id !== state.champion && (
        <div className="mt-5 text-center font-display text-2xl animate-pop">
          {reveal?.jackpotWon ? (
            <span className="text-neon-gold">{champion?.name} wins {money(state.settings.jackpot)}!</span>
          ) : (
            <span className="text-neon-pink">{champion?.name} lost it all!</span>
          )}
        </div>
      )}
    </div>
  );
}
