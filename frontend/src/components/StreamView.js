import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { socket } from "../lib/socket";
import Stage from "./Stage";
import { Feed, Reactions, Scoreboard } from "./Stages";
import { AudienceBoard } from "./Audience";
import { Avatar, Logo, Tag } from "./common";

/** Connects to a room as a read-only stream view. Never joins as a player. */
function useStream(code, streamKey) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [reactions, setReactions] = useState([]);
  const offset = useRef(0);

  useEffect(() => {
    const watch = () =>
      socket.emit("watchRoom", { code, key: streamKey }, (res) => {
        if (res?.error) setError(res.error);
      });
    const onState = (s) => {
      offset.current = s.serverNow - Date.now();
      setError(null);
      setState(s);
    };
    const onReaction = (r) => {
      setReactions((list) => [...list.slice(-20), { ...r, left: 10 + Math.random() * 80 }]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), 2600);
    };
    socket.on("connect", watch); // also re-watches after a reconnect
    socket.on("state", onState);
    socket.on("reaction", onReaction);
    if (socket.connected) watch();
    return () => {
      socket.off("connect", watch);
      socket.off("state", onState);
      socket.off("reaction", onReaction);
    };
  }, [code, streamKey]);

  // The game screens expect a `game` object. Nothing on the stream can act.
  const game = useMemo(
    () => ({
      reactions,
      connected: true,
      now: () => Date.now() + offset.current,
      send: async () => ({ error: "The stream view is read-only." }),
    }),
    [reactions]
  );
  return { state, error, game };
}

/**
 * Scales the whole page with the window, so a 1920x1080 capture looks like
 * the 1280px desktop layout, only bigger and easier to read on stream. A
 * stream can't scroll, so a screen that would be too tall (a big grid, say)
 * is shrunk to fit. This runs before each screen is painted, so it never flickers.
 */
function useStreamScale(state) {
  const [size, setSize] = useState(0);
  useEffect(() => {
    const onResize = () => setSize((n) => n + 1);
    window.addEventListener("resize", onResize);
    document.title = "Impossible · Stream view";
    return () => {
      window.removeEventListener("resize", onResize);
      document.documentElement.style.fontSize = "";
    };
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const base = Math.max(16, Math.min(window.innerWidth / 1280, window.innerHeight / 800) * 16);
    let px = base;
    root.style.fontSize = `${px}px`;
    // Borders and gaps in pixels don't shrink with the text, so re-measure a few times.
    for (let i = 0; i < 4 && root.scrollHeight > window.innerHeight && px > 11; i++) {
      px = Math.max(11, ((px * window.innerHeight) / root.scrollHeight) * 0.98);
      root.style.fontSize = `${px}px`;
    }
  }, [state, size]);
}

const joinHost = window.location.host;

function JoinBanner({ state }) {
  return (
    <div className="flex items-center gap-3 rounded-full border border-neon-gold/30 bg-black/40 px-5 py-2 text-lg">
      <span className="text-white/70">Play along at</span>
      <b>{joinHost}</b>
      <span className="text-white/40">·</span>
      <span className="text-white/70">code</span>
      <b className="font-display tracking-[0.2em] text-neon-gold">{state.code}</b>
    </div>
  );
}

function StreamLobby({ state }) {
  const host = state.players.find((p) => p.id === state.hostId);
  return (
    <div className="panel mx-auto max-w-5xl p-10 text-center animate-fadeIn">
      <div className="label">Join the game</div>
      <p className="mt-4 text-3xl">
        Go to <b className="text-neon-cyan">{joinHost}</b> and enter the code
      </p>
      <div className="my-4 font-display text-9xl tracking-[0.25em] text-neon-gold title-glow">{state.code}</div>
      <ul className="mt-8 flex flex-wrap justify-center gap-3">
        {state.players.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-2 text-xl font-bold animate-pop">
            <Avatar player={p} />
            {p.name}
            {p.id === state.hostId && <Tag tone="gold">Host</Tag>}
          </li>
        ))}
      </ul>
      <p className="mt-8 text-xl text-white/60 animate-pulse">
        {state.players.length} of 12 · waiting for {host?.name || "the host"} to start the show…
      </p>
    </div>
  );
}

/** The host's spoiler-free view of the game, made to be captured in OBS. */
export default function StreamView({ code, streamKey }) {
  const { state, error, game } = useStream(code, streamKey);
  useStreamScale(state);

  if (!state) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 text-center">
        <Logo />
        <p className={`max-w-xl text-xl ${error ? "text-neon-red" : "text-white/60 animate-pulse"}`}>{error || "Connecting to the studio…"}</p>
      </div>
    );
  }

  const host = state.players.find((p) => p.id === state.hostId);
  return (
    <div className="relative min-h-screen cursor-none overflow-hidden" data-stream-view>
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
        <Logo size="sm" />
        <JoinBanner state={state} />
        <span className="w-32" />
      </header>
      <main data-phase={state.phase} className="relative z-10 mx-auto max-w-7xl px-4 pb-6">
        {error && <p className="mb-4 rounded-2xl bg-neon-red/15 px-4 py-2 text-center text-neon-red">{error}</p>}
        {state.paused && (
          <div className="panel mb-4 border-neon-cyan/50 px-4 py-3 text-center font-bold text-neon-cyan">
            {host?.name || "The host"} froze the clock
          </div>
        )}
        {state.phase === "lobby" ? (
          <StreamLobby state={state} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="min-w-0" key={state.phase.split("_")[0] + (state.phase.endsWith("_intro") ? "i" : "")}>
              <Stage state={state} game={game} me={null} />
            </div>
            <div className="space-y-4">
              <Scoreboard state={state} me={null} />
              <AudienceBoard state={state} me={null} />
              <Feed feed={state.feed} />
            </div>
          </div>
        )}
      </main>
      <Reactions game={game} players={state.players} phase={state.phase} bar={false} />
    </div>
  );
}
