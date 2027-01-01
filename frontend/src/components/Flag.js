import React, { useState } from "react";
import { Icon } from "./common";

/**
 * Flagging on a reveal screen: "this question has a problem". A small Flag
 * button sits at the top of the reveal, where it's always on screen, even on
 * a small phone; tapping it opens the reasons. Shown whenever the server says
 * the question on screen can be flagged.
 */
export function FlagButton({ state, onOpen, open }) {
  if (!state.flag) return null;
  const done = !!state.flag.mine;
  return (
    <button
      data-play="flag-open"
      onClick={onOpen}
      aria-expanded={open}
      className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold normal-case tracking-normal transition ${
        done ? "border-neon-gold/50 text-neon-gold" : "border-white/15 text-white/50 hover:border-white/40 hover:text-white"
      }`}
      title="Flag a problem with this question"
    >
      <Icon name="flag" className="h-3.5 w-3.5" />
      {done ? "Flagged" : "Flag"}
    </button>
  );
}

/** The reasons, shown under the header once the Flag button is tapped. */
export function FlagReasons({ state, game, onDone }) {
  const [error, setError] = useState(null);
  if (!state.flag) return null;
  const { reasons, mine } = state.flag;
  const flag = async (reason) => {
    setError(null);
    const res = await game.send("flagQuestion", { reason });
    if (res.error) setError(res.error);
    else onDone();
  };
  return (
    <div className="mb-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-white/5 px-3 py-2 text-sm animate-fadeIn" aria-label="Flag this question">
      <span className="text-white/60">What's wrong with it?</span>
      {Object.entries(reasons).map(([reason, label]) => (
        <button
          key={reason}
          data-play="flag"
          onClick={() => flag(reason)}
          aria-pressed={mine === reason}
          className={`rounded-full border px-3 py-1 font-medium transition ${
            mine === reason ? "border-neon-gold bg-neon-gold/15 text-neon-gold" : "border-white/20 text-white/80 hover:border-white/50 hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
      {error && <span className="w-full text-center text-neon-red">{error}</span>}
    </div>
  );
}

/** Open/closed state for the two pieces above; closes itself when the screen moves on. */
export function useFlagMenu(state) {
  const [open, setOpen] = useState(false);
  const key = state.flag ? state.phase + (state.question?.text || state.grid?.lead || "") : null;
  const [forKey, setForKey] = useState(key);
  if (key !== forKey) {
    setForKey(key);
    setOpen(false);
  }
  return { open: open && !!state.flag, toggle: () => setOpen((o) => !o), close: () => setOpen(false) };
}

/** As markdown, ready to paste into a GitHub issue. */
function reportText(report) {
  return report
    .map((f) => {
      const reasons = f.reasons.map((r) => `${r.label} ×${r.names.length} (${r.names.join(", ")})`).join("; ");
      const detail = f.kind === "grid" ? `answer: ${f.answer}; impossible: ${f.impossible.join(", ")}` : `answer: ${f.answer}; impossible: ${f.impossible[0]}`;
      const where = f.games > 1 ? `, in ${f.games} games` : "";
      return `- [ ] ${f.kind === "grid" ? "**Grid:** " : ""}**${f.text}** (${detail})\n  - ${reasons}${where}`;
    })
    .join("\n");
}

/** Host-only: the questions players flagged this session. */
export function FlagReport({ state, report: given, note = "Only you can see this. It covers every game in this room tonight." }) {
  const [copied, setCopied] = useState(false);
  const report = given || state?.flagReport;
  if (!report?.length) return null;
  const copy = async () => {
    const text = reportText(report);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy the flagged questions:", text);
    }
  };
  return (
    <div className="panel mt-6 p-5 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-lg">
          <Icon name="flag" className="h-5 w-5 text-neon-gold" /> Flagged questions ({report.length})
        </h3>
        <button data-host="copy-flags" className="btn-secondary px-3 py-2 text-sm" onClick={copy} title="Copy as a checklist, ready to paste into a GitHub issue">
          {copied ? "Copied" : "Copy list"}
        </button>
      </div>
      <p className="mt-1 text-sm text-white/50">{note}</p>
      <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
        {report.map((f) => (
          <li key={f.id} className="rounded-xl bg-white/5 px-3 py-2">
            <div className="font-bold">
              {f.kind === "grid" && <span className="mr-1 text-neon-gold">Grid:</span>}
              {f.text}
            </div>
            <div className="text-xs text-white/50">
              Answer: {f.answer} · Impossible: {f.impossible.join(", ")}
              {f.games > 1 && ` · in ${f.games} games`}
              {f.lastFlagged && ` · last flagged ${new Date(f.lastFlagged).toLocaleDateString()}`}
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {f.reasons.map((r) => (
                <span key={r.reason} className="rounded-full bg-neon-pink/15 px-2 py-0.5 text-xs text-neon-pink" title={r.names.join(", ")}>
                  {r.label} ×{r.names.length}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
