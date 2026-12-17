import React, { useCallback, useEffect, useRef, useState } from "react";
import { sfx } from "../lib/sound";
import { session } from "../lib/socket";
import { Avatar, Icon, Lives, Stamp, Tag, money } from "./common";

/* ─────────────────────────── Try-it-yourself demos ─────────────────────────── */

/** Scrolls a result message into view when it changes, so it isn't hidden below the fold on phones. */
function useRevealOnChange(...deps) {
  const ref = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

const EXAMPLE = {
  question: "Which planet is closest to the Sun?",
  options: ["Venus", "The Moon", "Mercury"],
  correct: "Mercury",
  impossible: "The Moon",
};

const EXAMPLE_FEEDBACK = {
  correct: { text: "Correct! That's 100 points, plus a bonus for answering quickly.", cls: "bg-neon-lime/15 text-neon-lime" },
  wrong: { text: "Wrong, but no harm done: no points, and no penalty either.", cls: "bg-white/10 text-white/80" },
  impossible: {
    text: "IMPOSSIBLE! The Moon isn't a planet at all. In the real game that costs 100 points and freezes you out of the next question.",
    cls: "bg-neon-pink/15 text-neon-pink",
  },
};

/** A real-looking question to poke at: one right, one wrong, one impossible. */
function ExampleQuestion() {
  const [picked, setPicked] = useState(null);
  const feedbackRef = useRevealOnChange(picked);
  const kind = (opt) => (opt === EXAMPLE.correct ? "correct" : opt === EXAMPLE.impossible ? "impossible" : "wrong");

  const pick = (opt) => {
    if (picked) return;
    setPicked(opt);
    const k = kind(opt);
    k === "correct" ? sfx.correct() : k === "impossible" ? sfx.impossible() : sfx.wrong();
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-stage-950/60 p-4">
      <div className="label mb-2">Try it: tap an answer</div>
      <p className="mb-3 text-lg font-extrabold">{EXAMPLE.question}</p>
      <div className="grid gap-2">
        {EXAMPLE.options.map((opt, i) => {
          const k = kind(opt);
          let cls = "border-white/10 bg-stage-800 hover:border-neon-cyan";
          if (picked) {
            if (k === "correct") cls = "border-neon-lime bg-neon-lime/15";
            else if (k === "impossible") cls = "border-neon-pink bg-neon-pink/15";
            else cls = "border-white/5 bg-white/5 opacity-60";
          }
          return (
            <button
              key={opt}
              onClick={() => pick(opt)}
              disabled={!!picked}
              className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-left font-bold transition disabled:cursor-default ${cls}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/30 font-display text-sm text-white/70">
                {"ABC"[i]}
              </span>
              <span className="flex-1">{opt}</span>
              {picked && k === "impossible" && <Stamp>Impossible</Stamp>}
              {picked && k === "correct" && <Stamp tone="lime">Correct</Stamp>}
            </button>
          );
        })}
      </div>
      {picked && (
        <div ref={feedbackRef} className="mt-3 animate-pop">
          <p className={`rounded-xl px-3 py-2 text-center text-sm font-bold ${EXAMPLE_FEEDBACK[kind(picked)].cls}`}>
            {EXAMPLE_FEEDBACK[kind(picked)].text}
          </p>
          <button className="mt-2 w-full text-sm text-white/60 underline-offset-4 hover:text-white hover:underline" onClick={() => setPicked(null)}>
            Try a different answer
          </button>
        </div>
      )}
    </div>
  );
}

const GRID = {
  lead: "Which term used in the game of chess…",
  ask: "…refers to one piece attacking two or more pieces at once?",
  tiles: ["En passant", "Huff", "Fork", "Trump", "Stalemate", "Box out", "Bear off", "En prise", "En garde"],
  impossible: { Huff: "draughts", Trump: "card games", "Box out": "basketball", "Bear off": "backgammon", "En garde": "fencing" },
  correct: "Fork",
};
const IMPOSSIBLE_COUNT = Object.keys(GRID.impossible).length;

/** A pocket-sized version of The Grid, both halves. */
function MiniGrid() {
  const [picks, setPicks] = useState([]);
  const [status, setStatus] = useState("playing"); // playing | banked | bust | perfect
  const [answer, setAnswer] = useState(null);
  const feedbackRef = useRevealOnChange(status, answer);
  const found = picks.filter((t) => GRID.impossible[t]).length;
  const part2 = status !== "playing";

  const tap = (tile) => {
    if (!part2) {
      if (picks.includes(tile)) return;
      const next = [...picks, tile];
      setPicks(next);
      if (GRID.impossible[tile]) {
        sfx.cash();
        if (next.filter((t) => GRID.impossible[t]).length === IMPOSSIBLE_COUNT) setStatus("perfect");
      } else {
        sfx.impossible();
        setStatus("bust");
      }
    } else if (!answer && !(GRID.impossible[tile] && picks.includes(tile))) {
      setAnswer(tile);
      tile === GRID.correct ? sfx.correct() : sfx.wrong();
    }
  };

  const reset = () => {
    setPicks([]);
    setStatus("playing");
    setAnswer(null);
  };

  const tileClass = (tile) => {
    const picked = picks.includes(tile);
    const isImp = !!GRID.impossible[tile];
    if (answer) {
      if (tile === GRID.correct) return "border-neon-gold bg-neon-gold/20";
      if (isImp) return "border-neon-pink/40 bg-neon-pink/10 opacity-60";
      return tile === answer ? "border-white/30 bg-white/10" : "border-white/5 bg-white/5 opacity-60";
    }
    if (picked && isImp) return "border-neon-pink bg-neon-pink/20";
    if (picked) return "border-neon-red bg-neon-red/25 animate-shake";
    if (part2) return "border-white/10 bg-stage-800 hover:border-neon-gold";
    return "border-white/10 bg-stage-800 hover:border-neon-pink";
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-stage-950/60 p-4">
      <div className="label mb-2">{part2 ? "Part 2: find the answer" : "Try it: find the 5 impossible answers"}</div>
      <p className="mb-3 font-extrabold leading-snug">
        {GRID.lead}
        {part2 && <span className="block text-neon-cyan animate-fadeIn">{GRID.ask}</span>}
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {GRID.tiles.map((tile) => (
          <button
            key={tile}
            onClick={() => tap(tile)}
            disabled={!!answer || (!part2 && picks.includes(tile))}
            className={`flex min-h-[52px] items-center justify-center rounded-xl border-2 p-1 text-center text-xs font-bold leading-tight transition disabled:cursor-default sm:text-sm ${tileClass(
              tile
            )}`}
          >
            {tile}
          </button>
        ))}
      </div>

      <div ref={feedbackRef} className="mt-3 scroll-mb-4 text-center text-sm font-bold" aria-live="polite">
        {status === "playing" && (
          <div className="flex items-center justify-between gap-2">
            <span>
              Found <span className="text-neon-pink">{found}</span>/{IMPOSSIBLE_COUNT} · <span className="text-neon-gold">{money(found * 100)}</span>
            </span>
            <button className="btn-gold px-3 py-1.5 text-sm" onClick={() => setStatus("banked")} disabled={found === 0}>
              Bank {money(found * 100)}
            </button>
          </div>
        )}
        {status === "bust" && !answer && (
          <p className="text-neon-pink animate-pop">
            Bust! {picks[picks.length - 1]} really is a chess term. That grid's money is gone, but you can still win the bonus: pick the
            answer to part 2.
          </p>
        )}
        {status === "banked" && !answer && <p className="text-neon-gold animate-pop">Banked {money(found * 100)}! Now pick the answer to part 2.</p>}
        {status === "perfect" && !answer && <p className="text-neon-lime animate-pop">Perfect grid, +250 bonus! Now pick the answer to part 2.</p>}
        {answer && (
          <p className={`animate-pop ${answer === GRID.correct ? "text-neon-gold" : "text-white/70"}`}>
            {answer === GRID.correct ? "Fork! That's 200 points and £200 for the pot." : `Not quite: it's Fork. ${answer} is a different chess term.`}
          </p>
        )}
        {(status !== "playing" || answer) && (
          <button className="mt-2 text-white/60 underline-offset-4 hover:text-white hover:underline" onClick={reset}>
            Play the grid again
          </button>
        )}
      </div>
      {picks.some((t) => GRID.impossible[t]) && !answer && (
        <p className="mt-2 text-center text-xs text-white/50">
          {picks
            .filter((t) => GRID.impossible[t])
            .map((t) => `${t} is from ${GRID.impossible[t]}`)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

/* ─────────────────────────── Illustrations ─────────────────────────── */

const DEMO_PLAYERS = {
  ace: { id: "ace", name: "Ace", avatar: "🦊", connected: true },
  bea: { id: "bea", name: "Bea", avatar: "🐼", connected: true },
  cal: { id: "cal", name: "Cal", avatar: "🐸", connected: true },
  dee: { id: "dee", name: "Dee", avatar: "🦉", connected: true, dunce: true },
};

function LivesDemo() {
  const rows = [
    { p: DEMO_PLAYERS.ace, lives: 3, note: "Top third of the standings" },
    { p: DEMO_PLAYERS.bea, lives: 2, note: "Middle third" },
    { p: DEMO_PLAYERS.cal, lives: 1, note: "Bottom third" },
  ];
  return (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-stage-950/60 p-4">
      {rows.map(({ p, lives, note }, i) => (
        <div key={p.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2 animate-fadeIn" style={{ animationDelay: `${i * 0.15}s` }}>
          <Avatar player={p} size="sm" />
          <span className="flex-1 font-bold">{p.name}</span>
          <span className="hidden text-xs text-white/50 sm:inline">{note}</span>
          <Lives count={lives} />
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2 pt-1 text-center text-sm font-bold">
        <span className="rounded-xl bg-white/10 px-2 py-2">Wrong or too slow: lose a life</span>
        <span className="rounded-xl bg-neon-pink/15 px-2 py-2 text-neon-pink">Impossible: out instantly</span>
      </div>
    </div>
  );
}

function JackpotDemo() {
  return (
    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-stage-950/60 p-4 text-center">
      <div className="rounded-xl bg-neon-gold/10 p-3">
        <div className="flex justify-center">
          <Avatar player={DEMO_PLAYERS.ace} size="lg" ring />
        </div>
        <div className="mt-2 font-bold text-neon-gold">The champion</div>
        <p className="mt-1 text-xs text-white/70">Takes the pot, or gambles for {money(10000)}</p>
      </div>
      <div className="rounded-xl bg-white/5 p-3">
        <div className="flex justify-center pt-2">
          <Avatar player={DEMO_PLAYERS.dee} size="lg" />
        </div>
        <div className="mt-2 font-bold">Picked the impossible</div>
        <p className="mt-1 text-xs text-white/70">Earns a dunce hat for the rest of the game</p>
      </div>
    </div>
  );
}

function Rule({ children, tone = "cyan" }) {
  const dot = { cyan: "bg-neon-cyan", gold: "bg-neon-gold", pink: "bg-neon-pink", lime: "bg-neon-lime" }[tone];
  return (
    <li className="flex gap-3">
      <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <span>{children}</span>
    </li>
  );
}

/* ─────────────────────────── The steps ─────────────────────────── */

const STEPS = [
  {
    label: "Welcome",
    title: "Welcome to Impossible",
    tone: "pink",
    host: "Good evening, and welcome to the only quiz where a wrong answer isn't the worst answer.",
    body: () => (
      <>
        <p className="mb-4 text-white/85">
          Every question has a <b className="text-neon-lime">right</b> answer, a <b className="text-white">wrong</b> answer and an{" "}
          <b className="text-neon-pink">impossible</b> one: an answer that could never be right, however it's dressed up. Spot it and avoid
          it.
        </p>
        <ExampleQuestion />
      </>
    ),
  },
  {
    label: "Round 1",
    title: "The Qualifier",
    tone: "cyan",
    host: "Nobody goes home in round one. But everybody is being watched.",
    body: () => (
      <>
        <ul className="space-y-3 text-white/85">
          <Rule>Everyone answers each question at the same time.</Rule>
          <Rule tone="lime">
            A right answer scores <b>100</b>, plus up to <b>50</b> more for speed.
          </Rule>
          <Rule tone="pink">
            The impossible answer costs <b>100</b> and <b>freezes</b> you out of the next question.
          </Rule>
          <Rule tone="gold">Nobody is knocked out. Your score decides how many lives you take into the Final.</Rule>
        </ul>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/10 bg-stage-950/60 p-4">
          <Avatar player={DEMO_PLAYERS.bea} size="sm" />
          <span className="font-bold">Bea</span>
          <Tag tone="cyan">Frozen</Tag>
          <span className="text-sm text-white/60">sits this question out, thinking about her choices</span>
        </div>
      </>
    ),
  },
  {
    label: "Round 2",
    title: "The Grid",
    tone: "gold",
    host: "Nine answers. Half a question. Nerves of steel optional.",
    body: () => (
      <>
        <ul className="mb-4 space-y-2 text-white/85">
          <Rule tone="gold">
            <b>Part 1:</b> you see half a question. Tap the 5 impossible answers one at a time: <b>{money(100)}</b> each for the prize
            pot.
          </Rule>
          <Rule tone="pink">
            Tap a possible answer and you <b>bust</b>, losing that grid's money. <b>Bank</b> whenever you're nervous.
          </Rule>
          <Rule tone="lime">
            <b>Part 2:</b> the rest of the question appears. Pick the one right answer for a bonus, even if you busted.
          </Rule>
        </ul>
        <MiniGrid />
      </>
    ),
  },
  {
    label: "Round 3",
    title: "The Final",
    tone: "pink",
    host: "Everyone's in. Not everyone's coming out.",
    body: () => (
      <>
        <ul className="mb-4 space-y-2 text-white/85">
          <Rule tone="pink">Everyone plays, with lives earned from your score so far.</Rule>
          <Rule>Questions get harder as players drop out. The last one standing is the champion.</Rule>
        </ul>
        <LivesDemo />
      </>
    ),
  },
  {
    label: "Jackpot",
    title: "Crown on the line",
    tone: "gold",
    host: "Take the money and the crown… or risk it all on one question.",
    body: () => (
      <>
        <ul className="mb-4 space-y-2 text-white/85">
          <Rule tone="gold">
            The champion can <b>take the prize pot</b> and keep the crown, or <b>gamble</b> on one hard question for {money(10000)}.
          </Rule>
          <Rule tone="pink">
            Everyone else answers it too. If the champion gets it wrong, the <b>fastest right answer steals the crown</b>.
          </Rule>
        </ul>
        <JackpotDemo />
      </>
    ),
  },
  {
    label: "Audience",
    title: "Knocked out? Keep playing",
    tone: "cyan",
    host: "Out of the game? Never out of the show.",
    body: () => (
      <>
        <p className="mb-3 text-white/85">
          If you're knocked out of the Final, or join mid-game, you play on from the audience for audience points, with your own
          leaderboard:
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["Pick the champion", "Worth more the earlier you pick"],
            ["Play along", "+50 for right, −50 for impossible"],
            ["Grid call", "Who finds the most impossible answers? +100"],
            ["Jackpot call", "Take the money, or gamble? +100"],
          ].map(([name, desc]) => (
            <div key={name} className="rounded-xl bg-white/5 px-3 py-2">
              <div className="font-bold text-neon-cyan">{name}</div>
              <div className="text-sm text-white/70">{desc}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-white/60">The top scorer is crowned Best predictor at the end.</p>
      </>
    ),
  },
  {
    label: "Ready",
    title: "You're ready",
    tone: "lime",
    host: "That's everything. Remember: if it sounds right but couldn't possibly be… it's impossible.",
    body: () => (
      <ul className="space-y-3 text-white/85">
        <Rule tone="lime">Join with the 4-letter room code your host shares, or their invite link.</Rule>
        <Rule>Refreshing is fine: you'll drop straight back into your seat.</Rule>
        <Rule tone="gold">
          The host can <b>pause the clock</b> for everyone (you can still answer), and choose a slower <b>pace</b> for the whole game.
        </Rule>
        <Rule tone="pink">
          Forgotten something? The <b>?</b> button at the top of the screen brings this tour back any time.
        </Rule>
      </ul>
    ),
  },
];

const TONE_TEXT = { pink: "text-neon-pink", cyan: "text-neon-cyan", gold: "text-neon-gold", lime: "text-neon-lime" };

/* ─────────────────────────── The tour ─────────────────────────── */

/** The How to play tour: one step per round, with things to try. */
export function HowToPlay({ onClose }) {
  const [step, setStep] = useState(0);
  const touch = useRef(null);
  const last = step === STEPS.length - 1;
  const s = STEPS[step];

  const close = useCallback(() => {
    session.setTutorialSeen();
    onClose();
  }, [onClose]);

  const go = useCallback(
    (n) => {
      if (n < 0 || n >= STEPS.length) return;
      sfx.click();
      setStep(n);
    },
    []
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, go, close]);

  // Swipe left/right on phones.
  const onTouchStart = (e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY });
  const onTouchEnd = (e) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(step + (dx < 0 ? 1 : -1));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 animate-fadeIn sm:p-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="How to play"
        className="panel flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-7">
          <div>
            <div className={`label ${TONE_TEXT[s.tone]}`}>
              {s.label} · {step + 1} of {STEPS.length}
            </div>
            <h2 key={s.title} className={`mt-1 font-display text-2xl sm:text-3xl ${TONE_TEXT[s.tone]} animate-fadeIn`}>
              {s.title}
            </h2>
          </div>
          <button className="btn-secondary px-3 py-2" onClick={close} aria-label="Close how to play">
            <Icon name="close" />
          </button>
        </div>

        <div key={step} className="flex-1 overflow-y-auto px-5 py-4 animate-fadeIn sm:px-8">
          <p className="mb-4 border-l-4 border-white/15 pl-3 italic text-white/60">“{s.host}”</p>
          {s.body()}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-4 sm:px-8">
          <button className="btn-secondary px-4 py-2" onClick={() => go(step - 1)} disabled={step === 0}>
            Back
          </button>
          <div className="flex gap-1.5" role="tablist" aria-label="Steps">
            {STEPS.map((st, i) => (
              <button
                key={st.label}
                role="tab"
                aria-selected={i === step}
                aria-label={`${st.label}: ${st.title}`}
                onClick={() => go(i)}
                className={`h-2.5 rounded-full transition-all ${i === step ? "w-6 bg-neon-pink" : "w-2.5 bg-white/25 hover:bg-white/50"}`}
              />
            ))}
          </div>
          {last ? (
            <button className="btn-primary px-5 py-2" onClick={close}>
              Let's play
            </button>
          ) : (
            <button className="btn-primary px-5 py-2" onClick={() => go(step + 1)}>
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** A friendly prompt for first-time players. Hidden once they've seen the tour. */
export function NewPlayerNudge({ onOpen, className = "" }) {
  if (session.tutorialSeen()) return null;
  return (
    <button
      onClick={onOpen}
      className={`group flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-neon-cyan/50 bg-neon-cyan/10 px-4 py-3 text-left transition hover:border-neon-cyan hover:bg-neon-cyan/15 ${className}`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neon-cyan/20 font-display text-xl text-neon-cyan">?</span>
      <span className="flex-1">
        <span className="block font-bold">New to Impossible?</span>
        <span className="block text-sm text-white/70">Learn to play in about a minute, with a couple of things to try.</span>
      </span>
      <span className="font-bold text-neon-cyan transition group-hover:translate-x-1">Start</span>
    </button>
  );
}
