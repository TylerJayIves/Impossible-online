import React, { useEffect, useRef, useState } from "react";
import { Avatar, Icon, PaceSelector, SettingSlider, Tag } from "./common";
import { HowToPlay, NewPlayerNudge } from "./Tutorial";
import { openStreamView, streamUrl } from "../lib/stream";
import { FlagReport } from "./Flag";
import CategoryPicker from "./CategoryPicker";

/** Host-only: how to stream the game without showing your own answers. */
function StreamCard({ state }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(streamUrl(state));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy the stream view link:", streamUrl(state));
    }
  };
  return (
    <div className="mt-4 rounded-2xl border border-neon-cyan/20 bg-neon-cyan/5 p-4">
      <div className="flex items-center gap-2 font-bold">
        <Icon name="cast" className="h-5 w-5 text-neon-cyan" /> Streaming this game?
      </div>
      <p className="mt-1 text-sm text-white/70">
        Put the <b>stream view</b> on stream instead of this tab. It shows the game and the join code, but never anyone's answers before the reveal, so
        you can play here off camera.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button data-host="stream" className="btn-secondary px-3 py-2 text-sm" onClick={() => openStreamView(state)}>
          Open stream view
        </button>
        <button className="btn-secondary px-3 py-2 text-sm" onClick={copy} title="Paste into an OBS Browser Source (1920×1080)">
          <Icon name="link" className="h-4 w-4" />
          {copied ? "Link copied" : "Copy link for OBS"}
        </button>
      </div>
      <p className="mt-2 text-xs text-white/50">Keep the link to yourself: anyone with it can watch the game, though they can't play or control it.</p>
    </div>
  );
}

/**
 * A number setting: − and + buttons, and the number itself can be typed in
 * (it's applied on Enter or when you click away, kept within min–max).
 * `slider` adds a slider underneath, marking `defaultValue`.
 */
function Stepper({ label, value, min, max, step = 1, suffix = "", onChange, disabled, slider = false, defaultValue }) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false); // Escape: leave the box without applying what was typed
  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);
  const commit = () => {
    setEditing(false);
    if (cancelled.current) {
      cancelled.current = false;
      return setDraft(String(value));
    }
    const n = Math.round(Number(draft));
    if (draft.trim() === "" || !Number.isFinite(n)) return setDraft(String(value));
    const clamped = Math.min(max, Math.max(min, n));
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };
  const id = `setting-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="rounded-2xl bg-white/5 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={disabled ? undefined : id} className="font-medium text-white/80">
          {label}
        </label>
        <div className="flex items-center gap-2">
          {!disabled && (
            <button className="btn-secondary h-9 w-9 p-0" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label={`Less ${label}`}>
              −
            </button>
          )}
          {disabled ? (
            <span className="w-16 text-center font-display text-lg tabular-nums text-neon-cyan">
              {value}
              {suffix}
            </span>
          ) : (
            <span className="flex w-16 items-center justify-center font-display text-lg text-neon-cyan">
              <input
                id={id}
                type="text"
                inputMode="numeric"
                value={draft}
                onFocus={(e) => {
                  setEditing(true);
                  e.target.select();
                }}
                onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.target.blur();
                  if (e.key === "Escape") {
                    cancelled.current = true;
                    e.target.blur();
                  }
                }}
                style={{ width: `${Math.max(2, draft.length) + 0.6}ch` }}
                className="rounded-lg bg-transparent text-center tabular-nums outline-none ring-neon-cyan/50 focus:bg-white/10 focus:ring-2"
                aria-label={`${label} (${min} to ${max})`}
                title={`Type a number from ${min} to ${max}`}
              />
              {suffix}
            </span>
          )}
          {!disabled && (
            <button className="btn-secondary h-9 w-9 p-0" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label={`More ${label}`}>
              +
            </button>
          )}
        </div>
      </div>
      {slider && <SettingSlider label={label} min={min} max={max} step={step} value={value} defaultValue={defaultValue} onChange={onChange} disabled={disabled} />}
    </div>
  );
}

export default function Lobby({ state, game, me }) {
  const isHost = me?.id === state.hostId;
  const [copied, setCopied] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [error, setError] = useState(null);
  const contestants = state.players.filter((p) => p.status !== "spectator");
  const link = `${window.location.origin}${window.location.pathname}?code=${state.code}`;
  const lim = state.settingLimits;

  const act = async (event, payload) => {
    setError(null);
    const res = await game.send(event, payload);
    if (res.error) setError(res.error);
  };

  const copy = async () => {
    try {
      if (navigator.share && /Mobi/i.test(navigator.userAgent)) {
        await navigator.share({ title: "Impossible Online", text: `Join my game! Code ${state.code}`, url: link });
      } else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* cancelled */
    }
  };

  const set = (key) => (value) => act("updateSettings", { [key]: value });

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="panel min-w-0 p-5 sm:p-6 lg:col-span-3 animate-fadeIn">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label">Room code</div>
            <div data-room-code className="font-display text-5xl tracking-[0.2em] text-neon-gold title-glow sm:text-6xl">{state.code}</div>
          </div>
          <button className="btn-secondary" onClick={copy}>
            <Icon name="link" className="h-4 w-4" />
            {copied ? "Link copied" : "Invite friends"}
          </button>
        </div>

        <div className="mt-6 flex items-center justify-between">
          <h2 className="font-display text-xl text-white">
            Contestants <span className="text-white/40">({contestants.length}/12)</span>
          </h2>
          {isHost && (
            <button className="btn-secondary px-3 py-2 text-sm" onClick={() => act("addBot")} disabled={state.players.length >= 12}>
              <Icon name="plus" className="h-4 w-4" /> Add a bot
            </button>
          )}
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {state.players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2 animate-pop">
              <Avatar player={p} />
              <span className="flex-1 truncate font-bold">
                {p.name}
                {p.id === me?.id && <span className="ml-2 text-xs font-medium text-neon-cyan">(you)</span>}
              </span>
              {p.id === state.hostId && <Tag tone="gold">Host</Tag>}
              {p.isBot && <Tag>Bot</Tag>}
              {!p.connected && <span className="text-xs text-white/40">reconnecting…</span>}
              {isHost && p.id !== me?.id && (
                <button className="text-white/40 hover:text-neon-red" onClick={() => act("kick", { playerId: p.id })} aria-label={`Remove ${p.name}`}>
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <NewPlayerNudge className="mt-5" onOpen={() => setShowRules(true)} />
        {showRules && <HowToPlay onClose={() => setShowRules(false)} />}
        {contestants.length < 2 && (
          <p className="mt-4 text-center text-white/60">
            Waiting for more players… {isHost && "Share the code, or add a bot to play solo."}
          </p>
        )}
      </div>

      <div className="panel flex min-w-0 flex-col p-5 sm:p-6 lg:col-span-2 animate-fadeIn">
        <h2 className="mb-3 font-display text-xl">Game settings</h2>
        <div className="space-y-2">
          <CategoryPicker state={state} game={game} disabled={!isHost} />
          <Stepper
            label="Qualifier questions"
            value={state.settings.qualifierQuestions}
            min={lim.qualifierQuestions[0]}
            max={lim.qualifierQuestions[1]}
            onChange={set("qualifierQuestions")}
            disabled={!isHost}
            slider
            defaultValue={state.settingDefaults?.qualifierQuestions}
          />
          <Stepper
            label="Grids"
            value={state.settings.gridRounds}
            min={lim.gridRounds[0]}
            max={lim.gridRounds[1]}
            onChange={set("gridRounds")}
            disabled={!isHost}
            slider
            defaultValue={state.settingDefaults?.gridRounds}
          />
          <PaceSelector state={state} game={game} disabled={!isHost} />
        </div>
        {isHost && state.streamKey && <StreamCard state={state} />}
        {isHost && <FlagReport state={state} />}
        <div className="mt-auto pt-6">
          {error && <p className="mb-3 text-center text-neon-red">{error}</p>}
          {isHost ? (
            <button
              data-host="start"
              className="btn-primary w-full py-4 text-2xl animate-glow"
              disabled={contestants.length < 2 || state.categoryCheck?.ok === false}
              title={state.categoryCheck?.ok === false ? state.categoryCheck.reason : undefined}
              onClick={() => act("startGame")}
            >
              Start the show
            </button>
          ) : (
            <p className="rounded-2xl bg-white/5 p-4 text-center text-white/70">
              Waiting for <b>{state.players.find((p) => p.id === state.hostId)?.name || "the host"}</b> to start the show…
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
