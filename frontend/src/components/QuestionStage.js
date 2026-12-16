import React, { useEffect, useState } from "react";
import { sfx } from "../lib/sound";
import { Avatar, Lives, Stamp, Timer, money } from "./common";

const LETTERS = ["A", "B", "C", "D", "E"];

/** Everyone in The Final, with their lives. Knocked-out players stay on the board, greyed out. */
function FinalField({ state, me }) {
  const inFinal = state.players.filter((p) => p.status === "playing" || (p.outRound === 3 && p.id !== state.champion));
  const standing = inFinal.filter((p) => p.status === "playing");
  const sorted = [...inFinal].sort(
    (a, b) => (b.status === "playing") - (a.status === "playing") || b.lives - a.lives || b.score - a.score
  );
  return (
    <div className="mb-5">
      <div className="mb-2 text-xs font-bold uppercase tracking-widest text-white/50">
        {standing.length} of {inFinal.length} still standing
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {sorted.map((p) => (
          <div
            key={p.id}
            className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${p.id === me?.id ? "bg-neon-cyan/10 ring-1 ring-neon-cyan/40" : "bg-white/5"} ${
              p.status !== "playing" ? "opacity-40 grayscale" : ""
            }`}
          >
            <Avatar player={p} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.name}</span>
            {p.status === "playing" ? <Lives count={p.lives} size="sm" /> : <span className="text-[10px] font-bold text-neon-pink">OUT</span>}
          </div>
        ))}
      </div>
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
    const rv = state.reveal;
    const meId = state.youId;
    const byId = (id) => state.players.find((p) => p.id === id);
    const gambler = byId(rv.previousChampion);
    const thief = byId(rv.stolenBy);
    if (meId === rv.previousChampion) {
      if (r === "correct") text = `You won ${money(state.settings.jackpot)}, and the crown is yours!`;
      else if (thief) text = `${r === "impossible" ? "IMPOSSIBLE! " : "Wrong! "}${thief.name} stole your crown.`;
      else text = "You lost the money, but nobody could steal your crown.";
    } else if (meId === rv.stolenBy) {
      text = "You stole the crown!";
    } else if (r === "correct") {
      text = rv.jackpotWon ? `Correct, but ${gambler?.name} got it too. No steal.` : `Correct, but ${thief?.name} was faster.`;
    } else if (r === "impossible") text = "IMPOSSIBLE! Enjoy your dunce hat.";
    else if (r === "wrong") text = "Wrong answer. No steal for you.";
    else text = "Too slow! No answer.";
    const stealStyle = meId === rv.stolenBy || (meId === rv.previousChampion && rv.jackpotWon) ? "bg-neon-gold/20 text-neon-gold" : null;
    return <div className={`mt-5 rounded-2xl px-4 py-3 text-center text-lg font-bold animate-pop ${stealStyle || styles[r]}`}>{text}</div>;
  } else if (kind === "final" && r !== "correct" && state.reveal.spared) {
    text = "That would have knocked out everyone left, so nobody goes!";
  } else if (kind === "final" && r === "impossible") {
    text = "IMPOSSIBLE! You're out of The Final.";
  } else if (kind === "final" && (r === "wrong" || r === "timeout")) {
    const lead = r === "wrong" ? "Wrong answer" : "Too slow";
    text = result.out ? `${lead}, and that was your last life. You're out!` : `${lead}: you lose a life (${result.lives} left).`;
  } else if (r === "correct") text = `Correct! +${delta}`;
  else if (r === "impossible") {
    text = state.reveal.spared ? "Everyone went impossible! −100, but nobody is frozen." : "IMPOSSIBLE! −100 and frozen for the next question.";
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
  // On the jackpot, `champion` is whoever gambled (the crown may change hands at the reveal).
  const champion = players.find((p) => p.id === (kind === "jackpot" && reveal?.previousChampion ? reveal.previousChampion : state.champion));
  const isGambler = me?.id === champion?.id;
  const eligible = players.filter((p) =>
    kind === "r1"
      ? p.status === "playing" && !p.frozen
      : kind === "final"
      ? p.status === "playing"
      : p.id === champion?.id || p.status === "out"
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
        <span className="text-white/50">
          Question {state.progress.finalIndex} · last one standing wins
        </span>
      </>
    ) : (
      <>
        <span className="text-neon-gold">The Jackpot Question</span>
        <span className="text-white/50">
          {isGambler || playingAlong ? `for ${money(state.settings.jackpot)}` : "Steal the crown"}
        </span>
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
    } else if (kind === "jackpot" && !isGambler) {
      status = selected
        ? `Locked in! If ${champion?.name} gets it wrong, the fastest correct answer steals the crown…`
        : `Steal chance! ${champion?.name} is going for the jackpot. If they get it wrong, the fastest correct answer takes the crown.`;
    } else if (kind === "jackpot" && isGambler) {
      status = selected
        ? "Locked in. Everyone else is trying to steal your crown…"
        : "Get it right for the jackpot. Get it wrong and anyone who answers correctly could steal your crown!";
    }
    else if (kind === "r1" && me?.frozen) status = "You're FROZEN for this question after picking an impossible answer.";
    else if (selected) status = `Locked in! Waiting for the others… (${answeredCount}/${eligible.length})`;
  }

  return (
    <div className={`panel p-5 sm:p-8 animate-fadeIn ${kind === "jackpot" ? "border-neon-gold/50 shadow-neon-gold/20" : ""}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm font-bold uppercase tracking-widest">{heading}</div>
      {kind === "final" && <FinalField state={state} me={me} />}
      {!isReveal && <Timer endsAt={state.phaseEndsAt} duration={state.phaseDuration} now={game.now} pausedLeft={state.paused ? state.pausedRemaining : null} tick={canAnswer && !selected} />}

      <h2 key={question.text} className="my-6 text-center text-2xl font-extrabold leading-snug sm:text-4xl animate-fadeIn">
        {question.text}
      </h2>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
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
              <span className="min-w-0 flex-1">{opt}</span>
              {isReveal && isImpossible && (
                <span className="shrink-0">
                  <Stamp>Impossible</Stamp>
                </span>
              )}
              {isReveal && isCorrect && (
                <span className="shrink-0">
                  <Stamp tone="lime">Correct</Stamp>
                </span>
              )}
              {pickers.length > 0 && (
                <span className="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-xs font-bold text-white/70 sm:hidden" title={pickers.map((p) => p.name).join(", ")}>
                  {pickers.length}
                </span>
              )}
              {pickers.length > 0 && (
                <span className="hidden -space-x-2 sm:flex">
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
      {isReveal && kind === "jackpot" && !isGambler && reveal?.stolenBy !== me?.id && (
        <div className="mt-5 text-center font-display text-2xl animate-pop">
          {reveal?.jackpotWon ? (
            <span className="text-neon-gold">
              {champion?.name} wins {money(state.settings.jackpot)}!
            </span>
          ) : reveal?.stolenBy ? (
            <span className="text-neon-pink">{players.find((p) => p.id === reveal.stolenBy)?.name} steals the crown!</span>
          ) : (
            <span className="text-neon-pink">{champion?.name} lost the money, but keeps the crown</span>
          )}
        </div>
      )}
    </div>
  );
}
