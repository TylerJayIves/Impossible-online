import React, { useEffect, useRef, useState } from "react";
import { sfx } from "../lib/sound";

const ICON_PATHS = {
  pause: "M8 5v14M16 5v14",
  play: "M7 5l12 7-12 7z",
  sound: "M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11",
  mute: "M4 9v6h4l5 4V5L8 9H4zM16 9l5 6M21 9l-5 6",
  help: "M9.5 9a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 4M12 17h.01",
  close: "M6 6l12 12M18 6L6 18",
  link: "M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1",
  plus: "M12 5v14M5 12h14",
};

/** Simple line icons, so the interface doesn't lean on emoji. */
export function Icon({ name, className = "h-5 w-5" }) {
  const fill = name === "play";
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {name === "help" && <circle cx="12" cy="12" r="9" />}
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** Life pips for The Final: filled for each life left, out of 3. */
export function Lives({ count, max = 3, size = "md" }) {
  const dot = size === "sm" ? "h-2 w-2" : "h-3 w-3";
  return (
    <span className="inline-flex items-center gap-1" title={`${count} ${count === 1 ? "life" : "lives"} left`} aria-label={`${count} ${count === 1 ? "life" : "lives"} left`}>
      {Array.from({ length: max }).map((_, i) => (
        <span key={i} className={`${dot} rounded-full ${i < count ? "bg-neon-pink shadow-[0_0_6px_#ff2e88]" : "border border-white/25"}`} />
      ))}
    </span>
  );
}

/** Small uppercase text tag used instead of emoji markers. */
export function Tag({ children, tone = "muted", title }) {
  const tones = {
    muted: "bg-white/10 text-white/60",
    cyan: "bg-neon-cyan/15 text-neon-cyan",
    pink: "bg-neon-pink/15 text-neon-pink",
    gold: "bg-neon-gold/15 text-neon-gold",
  };
  return (
    <span title={title} className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tones[tone]}`}>
      {children}
    </span>
  );
}

export const money = (n) => `£${Number(n || 0).toLocaleString("en-GB")}`;

export function Logo({ size = "lg" }) {
  const cls = size === "lg" ? "text-5xl sm:text-7xl" : "text-xl sm:text-2xl";
  return (
    <div className={`font-display leading-none tracking-tight ${cls}`}>
      <span className="text-neon-pink title-glow">!</span>
      <span className="text-white">MPOSSIBLE</span>
      {size === "lg" && <div className="mt-2 text-center font-body text-base font-bold tracking-[0.6em] text-neon-cyan sm:text-xl">ONLINE</div>}
    </div>
  );
}

/** A little dunce hat, earned by picking the impossible answer on the jackpot question. */
function DunceHat({ size }) {
  const dims = size === "lg" ? "h-8 w-8 -top-5 -left-2" : size === "sm" ? "h-5 w-5 -top-3 -left-1.5" : "h-6 w-6 -top-4 -left-1.5";
  return (
    <svg viewBox="0 0 24 24" className={`pointer-events-none absolute -rotate-[18deg] ${dims}`} aria-label="Dunce hat" role="img">
      <path d="M12 1 L21 21 Q12 24 3 21 Z" fill="#f5f0e1" stroke="#1a1440" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M5.2 16.5 Q12 18.8 18.8 16.5" fill="none" stroke="#ff2e88" strokeWidth="1.6" />
      <text x="12" y="14.5" textAnchor="middle" fontSize="6.5" fontWeight="800" fontFamily="Rubik, sans-serif" fill="#1a1440">
        D
      </text>
    </svg>
  );
}

export function Avatar({ player, size = "md", ring = false }) {
  const s = size === "lg" ? "h-14 w-14 text-3xl" : size === "sm" ? "h-7 w-7 text-base" : "h-10 w-10 text-xl";
  return (
    <span className="relative inline-flex shrink-0" title={player?.dunce ? `${player?.name} (dunce)` : player?.name}>
      <span
        className={`inline-flex items-center justify-center rounded-full bg-white/10 ${s} ${ring ? "ring-2 ring-neon-gold" : ""} ${
          player && !player.connected ? "opacity-40 grayscale" : ""
        }`}
      >
        {player?.avatar || "?"}
      </span>
      {player?.dunce && <DunceHat size={size} />}
    </span>
  );
}

/** Countdown driven by the server's deadline, so every player sees the same clock. */
export function Timer({ endsAt, duration, now, tick = false, pausedLeft = null, className = "" }) {
  const [left, setLeft] = useState(() => (pausedLeft ?? Math.max(0, endsAt - now())));
  const lastSecond = useRef(null);

  useEffect(() => {
    if (pausedLeft !== null) {
      setLeft(pausedLeft);
      return undefined;
    }
    if (!endsAt) return undefined;
    const update = () => {
      const ms = Math.max(0, endsAt - now());
      setLeft(ms);
      const sec = Math.ceil(ms / 1000);
      if (tick && sec !== lastSecond.current && sec <= 5 && sec > 0) sfx.tick();
      lastSecond.current = sec;
    };
    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [endsAt, now, tick, pausedLeft]);

  if ((!endsAt && pausedLeft === null) || !duration) return null;
  const paused = pausedLeft !== null;
  const pct = Math.max(0, Math.min(100, (left / duration) * 100));
  const sec = Math.ceil(left / 1000);
  const urgent = sec <= 5;
  return (
    <div className={`w-full ${className}`} role="timer" aria-label={`${sec} seconds left`}>
      <div className="mb-1 flex items-center justify-end">
        <span className={`font-display text-2xl tabular-nums ${paused ? "text-white/50" : urgent ? "text-neon-red animate-pulse" : "text-neon-cyan"}`}>
          {paused ? `Paused · ${sec}` : sec}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
            paused ? "bg-white/30" : urgent ? "bg-neon-red" : "bg-gradient-to-r from-neon-cyan to-neon-pink"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const PACE_HINTS = {
  1: "The standard show.",
  1.5: "50% more time on every screen and answer clock.",
  2: "Double time everywhere. Great for big groups.",
  3: "Triple time. Nobody gets rushed.",
};

/** Host picks how long every screen and answer clock lasts. */
export function PaceSelector({ state, game, disabled = false }) {
  const current = state.settings.pace;
  const qualifierSeconds = Math.round(state.settings.answerTime * current);
  return (
    <div className="rounded-2xl bg-white/5 px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium text-white/80">Pace</span>
        <span className="text-xs text-white/50">Qualifier answers: {qualifierSeconds}s</span>
      </div>
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/30 p-1" role="radiogroup" aria-label="Pace">
        {state.paces.map((p) => (
          <button
            key={p.value}
            role="radio"
            aria-checked={current === p.value}
            disabled={disabled}
            onClick={() => game.send("updateSettings", { pace: p.value })}
            className={`rounded-lg px-1 py-2 text-xs font-bold transition sm:text-sm ${
              current === p.value ? "bg-neon-cyan text-stage-950" : "text-white/70 hover:bg-white/10 disabled:hover:bg-transparent"
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/50">{PACE_HINTS[current]}</p>
    </div>
  );
}

export function Modal({ onClose, children, title }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 animate-fadeIn" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="panel max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="font-display text-2xl text-neon-gold sm:text-3xl">{title}</h2>
          <button className="btn-secondary px-3 py-2" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function HowToPlay({ onClose }) {
  const Section = ({ n, title, children, color }) => (
    <div className="mb-5 rounded-2xl bg-white/5 p-4">
      <div className={`mb-1 font-display text-lg ${color}`}>
        Round {n}: {title}
      </div>
      <div className="space-y-1 text-white/80">{children}</div>
    </div>
  );
  return (
    <Modal onClose={onClose} title="How to play">
      <p className="mb-5 text-lg text-white/90">
        Every question has a <b className="text-neon-lime">right</b> answer, a <b className="text-white/70">wrong</b> answer and an{" "}
        <b className="text-neon-pink">IMPOSSIBLE</b> answer, one that can't be true however you look at it. Stay away from the
        impossible!
      </p>
      <Section n={1} title="The Qualifier" color="text-neon-cyan">
        <p>Everyone answers at once. A correct answer scores 100, plus up to 50 more for speed.</p>
        <p>
          Pick the impossible answer and you <b>lose 100</b> and are <b>frozen out</b> of the next question.
        </p>
        <p>Nobody is knocked out. Your score decides how many lives you start The Final with.</p>
      </Section>
      <Section n={2} title="The Grid" color="text-neon-gold">
        <p>
          A two-part question. First you only see the start, e.g. <i>"Which term used in the game of chess…"</i>, and nine answers.
          Five of them are impossible: they could never finish the question.
        </p>
        <p>
          <b>Part 1:</b> find the impossible answers one at a time. Each is worth 100 points and adds <b>£100 to the prize pot</b>.
          Clear all five for a 250 bonus. Hit a possible answer and you <b>bust</b>, losing that grid's haul. <b>Bank</b> whenever
          you like to keep it.
        </p>
        <p>
          <b>Part 2:</b> the rest of the question appears, e.g. <i>"…refers to one piece attacking two pieces at once?"</i> Pick the
          one correct answer for <b>200 points and £200</b>, even if you busted.
        </p>
        <p>Everyone plays every grid. Nobody is knocked out.</p>
      </Section>
      <Section n={3} title="The Final" color="text-neon-pink">
        <p>
          Everyone plays. Your score so far earns you lives: the top third start with <b>3</b>, the middle third with <b>2</b>
          and the bottom third with <b>1</b>.
        </p>
        <p>A wrong answer, or running out of time, costs a life. Lose them all and you're out.</p>
        <p>
          Pick the impossible answer and you're <b>out instantly</b>, however many lives you have. Questions get harder as
          the field thins out, and the last one standing is the champion.
        </p>
      </Section>
      <div className="rounded-2xl border border-neon-gold/40 bg-neon-gold/10 p-4">
        <div className="mb-1 font-display text-lg text-neon-gold">The Jackpot: crown on the line</div>
        <div className="space-y-1 text-white/80">
          <p>
            The champion can <b>take the prize pot</b> and keep the crown, or <b>gamble</b> on one hard question for the jackpot.
          </p>
          <p>
            Everyone else answers it too. If the champion gets it wrong, the <b>fastest correct answer steals the crown</b>.
          </p>
          <p>Pick the impossible answer and you earn a dunce hat.</p>
        </div>
      </div>
      <div className="mt-5 rounded-2xl border border-neon-cyan/40 bg-neon-cyan/10 p-4">
        <div className="mb-1 font-display text-lg text-neon-cyan">Knocked out? Join the audience</div>
        <div className="space-y-1 text-white/80">
          <p>Players who are knocked out (and anyone watching) keep playing for audience points, on their own leaderboard:</p>
          <p>
            <b>Pick the champion:</b> back a contestant to win. It's worth 100 for every rival still in the game when you
            pick, so early picks pay more.
          </p>
          <p>
            <b>Play along:</b> answer every question yourself. Right +50, impossible −50.
          </p>
          <p>
            <b>Grid call:</b> who will find the most impossible answers in each grid? +100.
          </p>
          <p>
            <b>Jackpot call:</b> will the champion take the money or gamble? +100.
          </p>
          <p>The top scorer is crowned Best predictor at the end.</p>
        </div>
      </div>
    </Modal>
  );
}

export function Stamp({ children, tone = "pink" }) {
  const colors = {
    pink: "border-neon-pink text-neon-pink",
    lime: "border-neon-lime text-neon-lime",
    gold: "border-neon-gold text-neon-gold",
    cyan: "border-neon-cyan text-neon-cyan",
  };
  return (
    <span
      className={`inline-block -rotate-6 rounded-lg border-2 px-1.5 py-0.5 font-display text-[10px] sm:border-4 sm:px-3 sm:py-1 sm:text-sm uppercase tracking-wider animate-stamp ${colors[tone]}`}
    >
      {children}
    </span>
  );
}
