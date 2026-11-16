import React, { useEffect, useRef, useState } from "react";
import { useGame } from "./lib/useGame";
import { isMuted, setMuted, sfx } from "./lib/sound";
import Home from "./components/Home";
import Lobby from "./components/Lobby";
import QuestionStage from "./components/QuestionStage";
import GridStage from "./components/GridStage";
import { Feed, GameOver, JackpotDecision, Reactions, RoundIntro, Scoreboard, Summary } from "./components/Stages";
import { HowToPlay, Logo } from "./components/common";

/** Plays sound effects as the show moves through its phases. */
function useSoundCues(state, me) {
  const prev = useRef({});
  useEffect(() => {
    if (!state) return;
    const p = prev.current;
    const phase = state.phase;
    if (phase !== p.phase) {
      if (phase.endsWith("_intro")) sfx.sting();
      else if (phase.endsWith("_question") || phase === "grid_play") sfx.whoosh();
      else if (phase.endsWith("_reveal") && phase !== "grid_reveal") {
        const mine = me && state.reveal?.results?.[me.id];
        if (phase === "jackpot_reveal") state.reveal?.jackpotWon ? sfx.fanfare() : sfx.impossible();
        else if (!mine || mine.result === "frozen") sfx.click();
        else if (mine.result === "correct") sfx.correct();
        else if (mine.result === "impossible") sfx.impossible();
        else sfx.wrong();
      } else if (phase === "jackpot_decision" || phase === "game_over") sfx.fanfare();
    }
    prev.current = { phase };
  }, [state, me]);
}

function Header({ state, game, onRules }) {
  const [muted, setM] = useState(isMuted());
  const toggle = () => {
    setMuted(!muted);
    setM(!muted);
  };
  const leave = () => {
    if (state.phase === "lobby" || state.phase === "game_over" || window.confirm("Leave the game? You won't be able to rejoin this round.")) {
      game.leaveRoom();
    }
  };
  return (
    <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4">
      <Logo size="sm" />
      <div className="flex items-center gap-2">
        <span className="hidden rounded-full bg-white/10 px-3 py-1.5 font-display text-sm tracking-widest text-neon-gold sm:inline">{state.code}</span>
        {!game.connected && <span className="rounded-full bg-neon-red/20 px-3 py-1.5 text-sm text-neon-red animate-pulse">Reconnecting…</span>}
        <button className="btn-secondary px-3 py-2" onClick={toggle} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"}>
          {muted ? "🔇" : "🔊"}
        </button>
        <button className="btn-secondary px-3 py-2" onClick={onRules} aria-label="How to play" title="How to play">
          ❓
        </button>
        <button className="btn-secondary px-3 py-2 text-sm" onClick={leave}>
          Leave
        </button>
      </div>
    </header>
  );
}

function Stage({ state, game, me }) {
  const props = { state, game, me };
  const { phase } = state;
  if (phase === "lobby") return <Lobby {...props} />;
  if (phase.endsWith("_intro")) return <RoundIntro {...props} />;
  if (phase === "r1_summary" || phase === "grid_summary") return <Summary {...props} />;
  if (phase === "grid_play" || phase === "grid_reveal") return <GridStage {...props} />;
  if (phase === "jackpot_decision") return <JackpotDecision {...props} />;
  if (phase === "game_over") return <GameOver {...props} />;
  return <QuestionStage {...props} />;
}

export default function App() {
  const game = useGame();
  const { state } = game;
  const [rules, setRules] = useState(false);
  const me = state?.players.find((p) => p.id === state.youId) || null;
  useSoundCues(state, me);

  if (!state) {
    if (game.resuming && game.connected) {
      return <div className="flex min-h-screen items-center justify-center font-display text-2xl text-white/60 animate-pulse">Rejoining…</div>;
    }
    return <Home game={game} />;
  }

  const inLobby = state.phase === "lobby";
  return (
    <div className="relative min-h-screen pb-24">
      <Header state={state} game={game} onRules={() => setRules(true)} />
      <main data-phase={state.phase} className="relative z-10 mx-auto max-w-7xl px-4">
        {inLobby ? (
          <Stage state={state} game={game} me={me} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div key={state.phase.split("_")[0] + (state.phase.endsWith("_intro") ? "i" : "")}>
              <Stage state={state} game={game} me={me} />
            </div>
            <div className="space-y-4">
              <Scoreboard state={state} me={me} />
              <Feed feed={state.feed} />
            </div>
          </div>
        )}
      </main>
      <Reactions game={game} players={state.players} />
      {rules && <HowToPlay onClose={() => setRules(false)} />}
    </div>
  );
}
