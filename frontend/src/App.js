import React, { useEffect, useRef, useState } from "react";
import { useGame } from "./lib/useGame";
import { isMuted, setMuted, sfx } from "./lib/sound";
import Home from "./components/Home";
import Stage from "./components/Stage";
import { Feed, Reactions, Scoreboard } from "./components/Stages";
import { AudienceBoard, AudienceCards } from "./components/Audience";
import { Icon, Logo, PaceSelector } from "./components/common";
import { HowToPlay } from "./components/Tutorial";
import { openStreamView } from "./lib/stream";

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
        if (phase === "jackpot_reveal") {
          const won = state.reveal?.jackpotWon ? state.reveal.previousChampion === me?.id : state.reveal?.stolenBy === me?.id;
          won ? sfx.fanfare() : state.reveal?.jackpotWon || state.reveal?.stolenBy ? sfx.sting() : sfx.impossible();
        }
        else if (!mine || mine.result === "frozen") sfx.click();
        else if (mine.result === "correct") sfx.correct();
        else if (mine.result === "impossible") sfx.impossible();
        else sfx.wrong();
      } else if (phase === "jackpot_decision" || phase === "game_over") sfx.fanfare();
    }
    prev.current = { phase };
  }, [state, me]);
}

const canPause = (state) => !!state.phaseEndsAt && !state.paused && state.phase !== "lobby" && state.phase !== "game_over";

/** Slim bar shown while the host has the clock frozen. Answering stays open underneath. */
function PauseBanner({ state, game, me }) {
  const isHost = me?.id === state.hostId;
  const host = state.players.find((p) => p.id === state.hostId);
  const [showPace, setShowPace] = useState(false);
  const resume = async () => {
    await game.send("resume");
    sfx.whoosh();
  };
  return (
    <div className="sticky top-2 z-30 mb-4 animate-fadeIn" role="status" aria-label="Clock paused">
      <div className="panel flex flex-wrap items-center gap-3 border-neon-cyan/50 px-4 py-3">
        <Icon name="pause" className="h-7 w-7 text-neon-cyan" />
        <div className="min-w-0 flex-1">
          <div className="font-bold">Clock paused</div>
          <div className="text-sm text-white/60">
            {isHost ? "Time is frozen for everyone. Players can still answer." : `${host?.name || "The host"} froze the clock. Take your time!`}
          </div>
        </div>
        {isHost && (
          <>
            <button className="btn-secondary px-3 py-2 text-sm" onClick={() => setShowPace((v) => !v)} aria-expanded={showPace}>
              Pace ▾
            </button>
            <button className="btn-primary px-5 py-2" onClick={resume}>
              <Icon name="play" className="h-4 w-4" /> Resume
            </button>
          </>
        )}
      </div>
      {isHost && showPace && (
        <div className="panel mt-2 p-3">
          <PaceSelector state={state} game={game} />
          <p className="mt-2 text-center text-xs text-white/40">A new pace starts from the next screen.</p>
        </div>
      )}
    </div>
  );
}

function Header({ state, game, me, onRules }) {
  const isHost = me?.id === state.hostId;
  const pause = async () => {
    await game.send("pause");
    sfx.click();
  };
  const skip = async () => {
    await game.send("skip");
    sfx.whoosh();
  };
  useEffect(() => {
    if (!isHost) return undefined;
    const onKey = (e) => {
      if (/input|textarea/i.test(e.target.tagName)) return;
      if (e.key === "n" || e.key === "N") {
        if (state.canSkip) skip();
        return;
      }
      if (e.key !== "p" && e.key !== "P") return;
      if (state.paused) game.send("resume");
      else if (canPause(state)) pause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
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
    <header className="relative z-10 mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-4">
      <Logo size="sm" />
      {/* On a narrow phone the buttons wrap onto a second line rather than push the page wider than the screen. */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
        <span className="hidden rounded-full bg-white/10 px-3 py-1.5 font-display text-sm tracking-widest text-neon-gold sm:inline">{state.code}</span>
        {!game.connected && <span className="rounded-full bg-neon-red/20 px-3 py-1.5 text-sm text-neon-red animate-pulse">Reconnecting…</span>}
        {isHost && state.streamKey && (
          <button
            data-host="stream"
            className="btn-secondary hidden px-3 py-2 text-sm sm:inline-flex"
            onClick={() => openStreamView(state)}
            aria-label="Open the stream view"
            title="Open a spoiler-free view of the game to capture in OBS"
          >
            <Icon name="cast" className="h-4 w-4" />
            <span className="hidden lg:inline">Stream view</span>
          </button>
        )}
        {isHost && canPause(state) && (
          <button className="btn-secondary px-3 py-2 text-sm" onClick={pause} aria-label="Freeze the clock for everyone" title="Freeze the clock for everyone (P)">
            <Icon name="pause" className="h-4 w-4" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        )}
        {state.canSkip && (
          <button
            className="btn-secondary px-3 py-2 text-sm"
            onClick={skip}
            data-host="next"
            aria-label={state.skipEndsQuestion ? "End this question now" : "Skip to the next screen"}
            title={state.skipEndsQuestion ? "End this question now (N)" : "Skip to the next screen (N)"}
          >
            <Icon name="skip" className="h-4 w-4" />
            <span className="hidden sm:inline">{state.skipEndsQuestion ? "End now" : "Next"}</span>
          </button>
        )}
        <button className="btn-secondary px-3 py-2" onClick={toggle} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"}>
          <Icon name={muted ? "mute" : "sound"} />
        </button>
        <button className="btn-secondary px-3 py-2" onClick={onRules} aria-label="How to play" title="How to play">
          <Icon name="help" />
        </button>
        <button className="btn-secondary px-3 py-2 text-sm" onClick={leave}>
          Leave
        </button>
      </div>
    </header>
  );
}


export default function App() {
  const game = useGame();
  const { state } = game;
  const [rules, setRules] = useState(false);
  const me = state?.players.find((p) => p.id === state.youId) || null;
  useSoundCues(state, me);

  // Each new screen starts at the top, so nobody lands halfway down a grid
  // because they'd scrolled down on the previous screen.
  const phase = state?.phase;
  useEffect(() => {
    if (phase) window.scrollTo({ top: 0 });
  }, [phase]);

  if (!state) {
    if (game.resuming && game.connected) {
      return <div className="flex min-h-screen items-center justify-center font-display text-2xl text-white/60 animate-pulse">Rejoining…</div>;
    }
    return <Home game={game} />;
  }

  const inLobby = state.phase === "lobby";
  return (
    <div className="relative min-h-screen pb-24">
      <Header state={state} game={game} me={me} onRules={() => setRules(true)} />
      <main data-phase={state.phase} className="relative z-10 mx-auto max-w-7xl px-4">
        {state.paused && <PauseBanner state={state} game={game} me={me} />}
        {inLobby ? (
          <Stage state={state} game={game} me={me} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            {/* On phones the audience panel goes under the stage, so a knocked-out
                player sees the question they're playing along with first. */}
            <div className="flex min-w-0 flex-col">
              <div className="order-last mt-4 sm:order-none sm:mt-0">
                <AudienceCards state={state} game={game} />
              </div>
              <div key={state.phase.split("_")[0] + (state.phase.endsWith("_intro") ? "i" : "")}>
                <Stage state={state} game={game} me={me} />
              </div>
            </div>
            <div className="space-y-4">
              <Scoreboard state={state} me={me} game={game} />
              <AudienceBoard state={state} me={me} />
              <Feed feed={state.feed} />
            </div>
          </div>
        )}
      </main>
      <Reactions game={game} players={state.players} phase={state.phase} />
      {rules && <HowToPlay onClose={() => setRules(false)} />}
    </div>
  );
}
