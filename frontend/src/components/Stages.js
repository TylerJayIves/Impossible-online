import React, { useState } from "react";
import { Avatar, Icon, Lives, Tag, Timer, money } from "./common";
import { FlagReport } from "./Flag";

const INTROS = {
  r1_intro: {
    round: "Round 1",
    title: "The Qualifier",
    color: "text-neon-cyan",
    lines: [
      "Right answer: 100 points, plus a speed bonus",
      "Impossible answer: −100 and FROZEN for the next question",
      "Nobody goes home: your score decides your lives in The Final",
    ],
  },
  grid_intro: {
    round: "Round 2",
    title: "The Grid",
    color: "text-neon-gold",
    lines: [
      "You see half a question and 9 answers. Find the 5 that are impossible: £100 each",
      "Pick a possible answer and you BUST. Bank to stay safe",
      "Then the rest of the question appears: pick the one correct answer for a bonus",
    ],
  },
  final_intro: {
    round: "Round 3",
    title: "The Final",
    color: "text-neon-pink",
    lines: [
      "Everyone plays, with 3, 2 or 1 lives earned from your score",
      "Wrong answer or too slow: lose a life",
      "Impossible answer: you're OUT, however many lives you have",
      "Last one standing plays for the jackpot",
    ],
  },
};

export function RoundIntro({ state, game, me }) {
  const intro = INTROS[state.phase];
  if (!intro) return null;
  return (
    <div className="panel relative overflow-hidden p-8 text-center sm:p-12">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-40 -translate-x-1/2 bg-gradient-to-b from-white/25 to-transparent blur-2xl animate-sweep" />
      <div className="label animate-fadeIn">{intro.round}</div>
      <h2 className={`my-4 font-display text-5xl sm:text-7xl ${intro.color} title-glow animate-pop`}>{intro.title}</h2>
      <ul className="mx-auto mt-6 max-w-md space-y-3 text-left">
        {intro.lines.map((l, i) => (
          <li key={l} className="flex gap-3 rounded-xl bg-white/5 px-4 py-3 font-medium animate-fadeIn" style={{ animationDelay: `${0.3 + i * 0.25}s` }}>
            <span className={intro.color}>▸</span> {l}
          </li>
        ))}
      </ul>
      {state.phase === "final_intro" && (
        <div className="mt-6 space-y-2 text-lg">
          {me?.status === "playing" && me.lives > 0 && (
            <p className="flex items-center justify-center gap-3">
              You start with <b className="font-display text-neon-pink">{me.lives}</b> {me.lives === 1 ? "life" : "lives"}
              <Lives count={me.lives} />
            </p>
          )}
          <p>
            Prize pot so far: <b className="font-display text-neon-gold">{money(state.pot)}</b>
          </p>
        </div>
      )}
      <Timer className="mx-auto mt-8 max-w-xs" endsAt={state.phaseEndsAt} duration={state.phaseDuration} now={game.now} pausedLeft={state.paused ? state.pausedRemaining : null} />
    </div>
  );
}

export function Summary({ state, game, me }) {
  const { summary, players } = state;
  if (!summary) return null;
  const byId = (id) => players.find((p) => p.id === id);
  const intoFinal = summary.next === "The Final";
  return (
    <div className="panel p-6 sm:p-8 animate-fadeIn">
      <h2 className="text-center font-display text-3xl text-white sm:text-4xl">{summary.title}</h2>
      <p className="mt-2 text-center text-white/70">
        {intoFinal
          ? "Everyone goes into The Final. Here are the lives you've earned."
          : "Nobody goes home. Climb the standings in The Grid to earn more lives for The Final."}
      </p>
      <div className="mt-6 flex items-center justify-between px-3 text-xs font-bold uppercase tracking-widest text-white/40">
        <span>Standings</span>
        <span>{intoFinal ? "Lives" : "Lives if The Final started now"}</span>
      </div>
      <ol className="mt-2 space-y-2">
        {summary.ranking.map((id, i) => {
          const p = byId(id);
          if (!p) return null;
          return (
            <li
              key={id}
              className={`flex items-center gap-3 rounded-2xl px-3 py-2 animate-pop ${p.id === me?.id ? "bg-neon-cyan/10 ring-1 ring-neon-cyan/40" : "bg-white/5"}`}
              style={{ animationDelay: `${Math.min(i, 10) * 0.08}s` }}
            >
              <span className="w-6 text-center font-display text-white/50">{i + 1}</span>
              <Avatar player={p} size="sm" />
              <span className="min-w-0 flex-1 truncate font-bold">{p.name}</span>
              <span className="w-14 text-right font-display tabular-nums">{p.score}</span>
              <span className="w-16 text-right">
                <Lives count={summary.lives[id]} />
              </span>
            </li>
          );
        })}
      </ol>
      <Timer className="mx-auto mt-8 max-w-xs" endsAt={state.phaseEndsAt} duration={state.phaseDuration} now={game.now} pausedLeft={state.paused ? state.pausedRemaining : null} />
    </div>
  );
}

export function JackpotDecision({ state, game, me }) {
  const champ = state.players.find((p) => p.id === state.champion);
  const isChamp = me?.id === state.champion;
  const [busy, setBusy] = useState(false);
  const decide = async (gamble) => {
    setBusy(true);
    await game.send("jackpotDecision", { gamble });
  };
  return (
    // On phones the buttons come straight after the pot; the explanation moves below them (order-last).
    <div className="panel flex flex-col border-neon-gold/40 p-4 text-center sm:block sm:p-10 animate-fadeIn">
      <div className="label animate-pop">Champion</div>
      <h2 className="mt-2 font-display text-2xl text-neon-gold sm:mt-3 sm:text-5xl title-glow">{champ?.name} is the champion!</h2>
      <p className="mt-3 text-base text-white/80 sm:mt-6 sm:text-lg">
        {isChamp ? "You" : champ?.name} can walk away with the prize pot of
      </p>
      <div className="my-1 font-display text-5xl text-white sm:my-2 sm:text-6xl">{money(state.pot)}</div>
      <p className="text-base text-white/80 sm:text-lg">
        …or gamble on one hard question for <b className="text-neon-gold">{money(state.settings.jackpot)}</b>.
      </p>
      <p className="order-last mx-auto mt-4 max-w-lg rounded-2xl bg-neon-pink/10 px-4 py-3 text-sm text-white/85 sm:mt-3 sm:text-base">
        <b className="text-neon-pink">The crown is on the line.</b> Everyone else answers the jackpot question too. If{" "}
        {isChamp ? "you get" : `${champ?.name} gets`} it wrong, the fastest correct answer steals the crown.
      </p>
      {isChamp ? (
        <div className="mt-4 grid gap-2 sm:mt-8 sm:grid-cols-2 sm:gap-3">
          <button data-play="take" className="btn-secondary py-3.5 text-lg sm:py-5 sm:text-xl" disabled={busy} onClick={() => decide(false)}>
            Take {money(state.pot)} and keep the crown
          </button>
          <button data-play="gamble" className="btn-gold py-3.5 text-lg animate-glow sm:py-5 sm:text-xl" disabled={busy} onClick={() => decide(true)}>
            Go for {money(state.settings.jackpot)}
          </button>
        </div>
      ) : (
        <p className="mt-5 animate-pulse text-lg font-bold text-white/70 sm:mt-8 sm:text-xl">
          Waiting for {champ?.name} to decide…
          {me?.status === "out" && <span className="mt-1 block text-base font-medium text-neon-cyan">If they gamble, get ready to steal!</span>}
        </p>
      )}
      <Timer className="mx-auto mt-4 w-full max-w-xs sm:mt-8" endsAt={state.phaseEndsAt} duration={state.phaseDuration} now={game.now} pausedLeft={state.paused ? state.pausedRemaining : null} tick={isChamp} />
      {isChamp && <p className="mt-2 text-sm text-white/50">If time runs out you keep the pot.</p>}
    </div>
  );
}

export function GameOver({ state, game, me }) {
  const isHost = me?.id === state.hostId;
  const byId = (id) => state.players.find((p) => p.id === id);
  const standings = (state.standings || []).map(byId).filter(Boolean);
  const champ = byId(state.champion);
  const [error, setError] = useState(null);
  const again = async () => {
    const res = await game.send("playAgain");
    if (res.error) setError(res.error);
  };
  return (
    <div className="panel p-6 sm:p-10 animate-fadeIn">
      <div className="text-center">
        <div className="label">Tonight's champion</div>
        <div className="my-3 flex justify-center">
          <Avatar player={champ} size="lg" ring />
        </div>
        <h2 className="font-display text-4xl text-neon-gold title-glow sm:text-6xl">{champ?.name}</h2>
        <p className="mt-3 text-xl">
          {state.crownedChampion && state.crownedChampion !== state.champion
            ? `Stole the crown from ${byId(state.crownedChampion)?.name} on the jackpot question!`
            : state.jackpotChoice === "gamble"
            ? state.prize > 0
              ? `Won the jackpot: ${money(state.prize)}!`
              : "Gambled the pot and lost the money, but kept the crown"
            : `Walked away with ${money(state.prize)}`}
        </p>
        {byId(state.bestPredictor) && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-neon-cyan/10 px-4 py-2 text-neon-cyan">
            <span className="label text-neon-cyan">Best predictor</span>
            <b>{byId(state.bestPredictor).name}</b>
            <span className="tabular-nums">{byId(state.bestPredictor).predictPoints} audience points</span>
          </p>
        )}
      </div>

      <ol className="mx-auto mt-8 max-w-xl space-y-2">
        {standings.map((p, i) => (
          <li key={p.id} className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${i === 0 ? "bg-neon-gold/20 border border-neon-gold/50" : "bg-white/5"}`}>
            <span className="w-8 font-display text-xl text-white/60">{["1st", "2nd", "3rd"][i] || `${i + 1}th`}</span>
            <Avatar player={p} size="sm" />
            <span className="flex-1 truncate font-bold">{p.name}</span>
            <span className="hidden text-xs text-white/50 sm:inline">
              {p.stats.correct} right · {p.stats.impossible} impossible · {p.stats.gridFound} grid
            </span>
            <span className="w-16 text-right font-display tabular-nums">{p.score}</span>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {isHost ? (
          <button data-host="play-again" className="btn-primary px-8 text-xl" onClick={again}>
            Play again
          </button>
        ) : (
          <p className="text-white/60">Waiting for the host to start another game…</p>
        )}
        <button className="btn-secondary" onClick={game.leaveRoom}>
          Leave
        </button>
      </div>
      {error && <p className="mt-3 text-center text-neon-red">{error}</p>}
      <FlagReport state={state} />
    </div>
  );
}

export function Scoreboard({ state, me, game }) {
  const isHost = me?.id === state.hostId;
  const kick = async (p) => {
    if (!window.confirm(`Remove ${p.name} from this game? They won't be able to rejoin this room.`)) return;
    const res = await game.send("kick", { playerId: p.id });
    if (res.error) window.alert(res.error);
  };
  const showAnswered = ["r1_question", "final_question", "jackpot_question", "grid_ask"].includes(state.phase);
  const rank = (p) => (p.id === state.champion ? 3 : p.status === "playing" ? 2 : p.status === "out" ? 1 : 0);
  const list = [...state.players].sort((a, b) => rank(b) - rank(a) || b.score - a.score);
  return (
    <aside className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-display text-lg">Scoreboard</h3>
        {state.phase !== "lobby" && (
          <span className="rounded-full bg-neon-gold/15 px-3 py-1 text-sm font-bold text-neon-gold" title="Prize pot">
            Pot {money(state.pot)}
          </span>
        )}
      </div>
      <ul className="space-y-1.5">
        {list.map((p) => (
          <li
            key={p.id}
            className={`flex items-center gap-2 rounded-xl px-2 py-1.5 transition ${p.id === me?.id ? "bg-neon-cyan/10 ring-1 ring-neon-cyan/40" : "bg-white/5"} ${
              p.status !== "playing" && p.id !== state.champion ? "opacity-50" : ""
            }`}
          >
            <Avatar player={p} size="sm" ring={p.id === state.champion} />
            {/* Name and tags share the space; tags wrap under the name when a row gets crowded. */}
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="min-w-0 max-w-full truncate text-sm font-bold">{p.name}</span>
              {p.id === state.hostId && <Tag tone="gold">Host</Tag>}
              {p.frozen && <Tag tone="cyan" title="Frozen for this question">Frozen</Tag>}
              {p.freezeNext && !p.frozen && <Tag tone="cyan" title="Frozen for the next question">Frozen next</Tag>}
              {p.status === "playing" && state.backing?.[p.id] > 0 && (
                <Tag title="Audience members backing this player to win">{state.backing[p.id]} backing</Tag>
              )}
              {showAnswered && p.status === "playing" && p.answered && (
                <Tag tone="cyan" title="Answered">
                  In
                </Tag>
              )}
            </span>
            {p.status === "playing" && state.phase.startsWith("final_") && <Lives count={p.lives} size="sm" />}
            {p.status === "out" && p.id !== state.champion && <span className="text-[10px] font-bold uppercase text-neon-pink">Out</span>}
            {p.status === "spectator" && <span className="text-[10px] font-bold uppercase text-white/50">Audience</span>}
            {!p.connected && <Tag title="Disconnected">Offline</Tag>}
            <span className="w-12 shrink-0 text-right font-display text-sm tabular-nums">{p.score}</span>
            {isHost && game && p.id !== me?.id && p.id !== state.champion && (
              <button
                className="-mr-1 rounded-lg p-1 text-white/30 transition hover:bg-neon-red/15 hover:text-neon-red"
                data-host="kick"
                data-player-name={p.name}
                onClick={() => kick(p)}
                aria-label={`Remove ${p.name} from the game`}
                title={`Remove ${p.name}`}
              >
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

export function Feed({ feed }) {
  if (!feed?.length) return null;
  const tones = { good: "text-neon-lime", bad: "text-neon-pink", info: "text-white/70" };
  return (
    <div className="panel p-4">
      <h3 className="label mb-2">Studio feed</h3>
      <ul className="space-y-1 text-sm">
        {[...feed].reverse().slice(0, 5).map((f, i) => (
          <li key={f.id} className={`${tones[f.tone]} ${i === 0 ? "animate-fadeIn font-bold" : "opacity-70"}`}>
            {f.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

const EMOJIS = ["👏", "😱", "😂", "🔥", "🤯", "💀"];

// Screens where the reaction bar would sit on top of answers on a phone.
const ANSWERING = ["r1_question", "final_question", "jackpot_question", "grid_play", "grid_ask", "jackpot_decision"];

export function Reactions({ game, players, phase, bar = true }) {
  const hideOnPhones = ANSWERING.includes(phase);
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 h-0">
        {game.reactions.map((r) => (
          <span key={r.id} className="absolute flex flex-col items-center text-4xl animate-floatUp" style={{ left: `${r.left}%` }}>
            {r.emoji}
            <span className="mt-1 rounded-full bg-black/50 px-2 text-xs font-bold">{players.find((p) => p.id === r.playerId)?.name}</span>
          </span>
        ))}
      </div>
      {bar && (
        <div
          className={`fixed bottom-3 left-1/2 z-40 -translate-x-1/2 gap-1 rounded-full border border-white/10 bg-stage-900/90 p-1.5 shadow-xl backdrop-blur ${
            hideOnPhones ? "hidden sm:flex" : "flex"
          }`}
        >
          {EMOJIS.map((e) => (
            <button key={e} className="h-10 w-10 rounded-full text-2xl transition hover:scale-125 hover:bg-white/10 active:scale-95" onClick={() => game.send("react", { emoji: e })} aria-label={`React ${e}`}>
              {e}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
