import React, { useEffect, useRef, useState } from "react";
import { sfx } from "../lib/sound";

const ICON_PATHS = {
  pause: "M8 5v14M16 5v14",
  play: "M7 5l12 7-12 7z",
  skip: "M5 5l10 7-10 7zM18 5v14",
  check: "M5 12l5 5L20 7",
  chevron: "M6 9l6 6 6-6",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  cast: "M3 8V6a2 2 0 012-2h14a2 2 0 012 2v12a2 2 0 01-2 2h-6M3 12a8 8 0 018 8M3 16a4 4 0 014 4M3 20h.01",
  sound: "M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11",
  mute: "M4 9v6h4l5 4V5L8 9H4zM16 9l5 6M21 9l-5 6",
  help: "M9.5 9a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 4M12 17h.01",
  close: "M6 6l12 12M18 6L6 18",
  link: "M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1",
  plus: "M12 5v14M5 12h14",
};

/** Simple line icons, so the interface doesn't lean on emoji. */
export function Icon({ name, className = "h-5 w-5" }) {
  const fill = name === "play" || name === "skip";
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
    <span title={title} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tones[tone]}`}>
      {children}
    </span>
  );
}

export { money } from "../lib/format";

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
/**
 * A settings slider that shows where a normal game sits: a marker at the
 * default, labels under the track (`marks`), and a Reset button once the
 * host has moved away from it. Guests see it too, greyed out, so everyone can
 * tell how far from a normal game the host has set things.
 */
export function SettingSlider({ label, min, max, step = 1, value, defaultValue, onChange, disabled, marks, resetLabel }) {
  const pct = (v) => ((v - min) / (max - min)) * 100;
  // Line the marker up with the slider's thumb (16px wide), which stops half a thumb from each end.
  const at = (v) => `calc(${pct(v)}% + ${(0.5 - pct(v) / 100) * 16}px)`;
  const moved = defaultValue !== undefined && value !== defaultValue;
  return (
    <div className="mt-3">
      <div className="relative">
        {defaultValue !== undefined && (
          <span className="pointer-events-none absolute top-0 h-full w-0.5 -translate-x-1/2 rounded bg-neon-gold/70" style={{ left: at(defaultValue) }} aria-hidden="true" />
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="relative w-full accent-neon-cyan disabled:opacity-60"
          aria-label={`${label} slider`}
          aria-valuetext={marks?.find((m) => m.value === value)?.label}
        />
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-white/50">
        {(marks || [{ value: defaultValue, label: `Default ${defaultValue}` }]).map((m) => (
          <span
            key={m.value}
            // Labels at the ends line up with the ends of the track, so they never spill past it.
            className={`absolute whitespace-nowrap ${m.value === min ? "" : m.value === max ? "-translate-x-full" : "-translate-x-1/2"} ${
              m.value === value ? "font-bold text-neon-cyan" : ""
            } ${m.value === defaultValue ? "text-neon-gold" : ""}`}
            style={m.value === min ? { left: 0 } : m.value === max ? { left: "100%" } : { left: at(m.value) }}
          >
            {m.label}
          </span>
        ))}
      </div>
      {moved && !disabled && (
        <div className="mt-1 text-right">
          <button className="text-xs font-bold text-neon-gold hover:underline" onClick={() => onChange(defaultValue)}>
            {resetLabel || `Reset to ${defaultValue}`}
          </button>
        </div>
      )}
    </div>
  );
}

/** Pace: one slider that stretches every clock in the game, from Normal to Very slow. */
export function PaceSelector({ state, game, disabled = false }) {
  const current = state.settings.pace;
  const paces = state.paces;
  const index = Math.max(0, paces.findIndex((p) => p.value === current));
  const normal = paces.findIndex((p) => p.value === (state.settingDefaults?.pace ?? 1));
  const seconds = Math.round(state.settings.answerTime * current);
  return (
    <div className="rounded-2xl bg-white/5 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-white/80">Pace</span>
        <span className="font-display text-lg text-neon-cyan">{paces[index]?.name}</span>
      </div>
      <SettingSlider
        label="Pace"
        min={0}
        max={paces.length - 1}
        value={index}
        defaultValue={normal}
        disabled={disabled}
        onChange={(i) => game.send("updateSettings", { pace: paces[i].value })}
        marks={paces.map((p, i) => ({ value: i, label: p.name }))}
        resetLabel="Back to Normal"
      />
      <p className="mt-2 text-xs text-white/50">
        {PACE_HINTS[current]} Round 1 answers: <b className="text-white/70">{seconds}s</b>.
      </p>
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
