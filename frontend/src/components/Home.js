import React, { useState } from "react";
import { session } from "../lib/socket";
import { Logo } from "./common";
import { HowToPlay, NewPlayerNudge } from "./Tutorial";

export default function Home({ game }) {
  const params = new URLSearchParams(window.location.search);
  const [name, setName] = useState(session.name());
  const [code, setCode] = useState((params.get("code") || "").toUpperCase().slice(0, 4));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const invited = !!params.get("code");

  const run = async (fn) => {
    setError(null);
    game.setNotice(null);
    if (!name.trim()) return setError("Enter your name first.");
    setBusy(true);
    session.setName(name.trim());
    const res = await fn();
    setBusy(false);
    if (res.error) setError(res.error);
    else if (invited) window.history.replaceState(null, "", window.location.pathname);
  };

  const create = () => run(() => game.createRoom(name.trim()));
  const join = (e) => {
    e?.preventDefault();
    if (code.length !== 4) return setError("Room codes are 4 letters.");
    run(() => game.joinRoom(code, name.trim()));
  };

  return (
    <div className="relative z-10 mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 py-10">
      <div className="mb-10 animate-pop">
        <Logo />
      </div>
      <p className="mb-8 text-center text-lg text-white/70">
        The quiz where one answer is right, one is wrong, and one is <span className="font-bold text-neon-pink">impossible</span>.
      </p>

      <div className="panel w-full p-6 sm:p-8 animate-fadeIn">
        <label className="label" htmlFor="name">
          Your name
        </label>
        <input
          id="name"
          className="input mt-2"
          maxLength={16}
          placeholder="e.g. Rick"
          value={name}
          autoFocus={!name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (code.length === 4 ? join() : create())}
        />

        {!invited && (
          <>
            <button className="btn-primary mt-5 w-full text-xl" disabled={busy || !game.connected} onClick={create}>
              Host a new game
            </button>
            <div className="my-5 flex items-center gap-3 text-white/40">
              <div className="h-px flex-1 bg-white/15" />
              <span className="text-sm font-bold uppercase tracking-widest">or join one</span>
              <div className="h-px flex-1 bg-white/15" />
            </div>
          </>
        )}

        <form className={`flex gap-3 ${invited ? "mt-5" : ""}`} onSubmit={join}>
          <input
            aria-label="Room code"
            className="input text-center font-display text-2xl uppercase tracking-[0.4em]"
            placeholder="CODE"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
          />
          <button className="btn-gold shrink-0 px-6 text-lg" disabled={busy || !game.connected} type="submit">
            Join
          </button>
        </form>

        {(error || game.notice) && (
          <p className="mt-4 rounded-xl bg-neon-red/15 px-4 py-2 text-center font-medium text-neon-red animate-shake" role="alert">
            {error || game.notice}
          </p>
        )}
        {!game.connected && (
          <p className="mt-4 text-center text-sm text-white/50 animate-pulse">Connecting to the studio…</p>
        )}
      </div>

      <NewPlayerNudge className="mt-6" onOpen={() => setShowRules(true)} />
      <button className="mt-4 text-white/60 underline-offset-4 hover:text-white hover:underline" onClick={() => setShowRules(true)}>
        How to play
      </button>
      {showRules && <HowToPlay onClose={() => setShowRules(false)} />}
    </div>
  );
}
