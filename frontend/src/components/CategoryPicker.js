import React, { useState } from "react";
import { Icon } from "./common";

/**
 * The host chooses which categories the questions come from: tick a whole
 * category, or open it to choose individual topics. Guests see the choice.
 * Everything chosen (settings.topics === null) means every category.
 */
export default function CategoryPicker({ state, game, disabled }) {
  const categories = state.categories || [];
  const allTopics = categories.flatMap((c) => c.topics.map((t) => t.id));
  const chosen = new Set(state.settings.topics || allTopics);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [error, setError] = useState(null);
  if (!categories.length) return null;

  const send = async (topics) => {
    setError(null);
    const res = await game.send("updateSettings", { topics: topics.length === allTopics.length ? null : topics });
    if (res.error) setError(res.error);
  };
  const setTopics = (ids, on) => {
    const next = new Set(chosen);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    if (!next.size) return setError("Keep at least one category.");
    send(allTopics.filter((t) => next.has(t)));
  };

  const stateOf = (c) => {
    const n = c.topics.filter((t) => chosen.has(t.id)).length;
    return n === 0 ? "none" : n === c.topics.length ? "all" : "some";
  };
  const picked = categories.filter((c) => stateOf(c) !== "none");
  const everything = chosen.size === allTopics.length;
  const summary = everything ? "All categories" : picked.map((c) => (stateOf(c) === "some" ? `${c.name} (some)` : c.name)).join(", ");
  const count = (c) => c.topics.filter((t) => chosen.has(t.id) || stateOf(c) === "none").reduce((n, t) => n + t.questions, 0);

  return (
    <div className="rounded-2xl bg-white/5 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-white/80">Categories</span>
        {!disabled && (
          <button data-host="categories" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Done" : "Choose"}
          </button>
        )}
      </div>
      <p className={`mt-1 text-sm ${everything ? "text-white/60" : "text-neon-cyan"}`}>{summary}</p>

      {open && !disabled && (
        <div className="mt-3 space-y-1.5" role="group" aria-label="Choose categories">
          <div className="flex gap-2 pb-1">
            <button className="btn-secondary shrink-0 whitespace-nowrap px-3 py-1 text-xs" onClick={() => send(allTopics)} disabled={everything}>
              Choose all
            </button>
            <span className="self-center text-xs text-white/40">Tap a category to include it, or the arrow to pick topics inside it.</span>
          </div>
          {categories.map((c) => {
            const s = stateOf(c);
            const isOpen = !!expanded[c.id];
            return (
              <div key={c.id} className="rounded-xl bg-black/20">
                <div className="flex items-center gap-2 px-2 py-1.5">
                  <button
                    data-host="category"
                    data-category-id={c.id}
                    role="checkbox"
                    aria-checked={s === "all" ? "true" : s === "some" ? "mixed" : "false"}
                    onClick={() => setTopics(c.topics.map((t) => t.id), s !== "all")}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Check state={s} />
                    <span className="min-w-0 flex-1 font-bold leading-tight">{c.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-white/40">
                      {count(c)}
                      <span className="sm:hidden"> q</span>
                      <span className="hidden sm:inline"> questions</span>
                    </span>
                  </button>
                  <button
                    className="shrink-0 rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
                    onClick={() => setExpanded((e) => ({ ...e, [c.id]: !isOpen }))}
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? "Hide" : "Show"} topics in ${c.name}`}
                  >
                    <Icon name="chevron" className={`h-4 w-4 transition ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                </div>
                {isOpen && (
                  <div className="space-y-0.5 pb-1.5 pl-9 pr-2">
                    {c.topics.map((t) => {
                      const on = chosen.has(t.id);
                      return (
                        <button
                          key={t.id}
                          data-host="topic"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => setTopics([t.id], !on)}
                          className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-sm hover:bg-white/5"
                        >
                          <Check state={on ? "all" : "none"} small />
                          <span className="flex-1">{t.name}</span>
                          <span className="text-xs tabular-nums text-white/40">
                            {t.questions} q · {t.grids} grid{t.grids === 1 ? "" : "s"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {error && <p className="pt-1 text-sm text-neon-red">{error}</p>}
        </div>
      )}
      <CheckNote state={state} />
    </div>
  );
}

/** What the picks hold against what the game needs. Shown when categories are narrowed. */
function CheckNote({ state }) {
  const check = state.categoryCheck;
  if (!check || state.settings.topics === null) return null;
  if (!check.ok) return <p className="mt-2 rounded-xl bg-neon-red/10 px-3 py-2 text-sm text-neon-red">{check.reason}</p>;
  return (
    <p className="mt-2 text-xs text-white/50">
      {check.questions} questions and {check.grids} grids in these categories: enough for this game.
    </p>
  );
}

function Check({ state, small = false }) {
  const size = small ? "h-4 w-4" : "h-5 w-5";
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-md border-2 ${size} ${
        state === "none" ? "border-white/30" : "border-neon-cyan bg-neon-cyan text-stage-950"
      }`}
    >
      {state === "all" && <Icon name="check" className="h-3 w-3" />}
      {state === "some" && <span className="h-0.5 w-2 rounded bg-stage-950" />}
    </span>
  );
}
