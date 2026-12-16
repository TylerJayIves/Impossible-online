import { money } from "./format";

/**
 * The message a player sees about their own answer at a reveal.
 *
 * Each round has its own small function, chosen from ROUNDS below, and each
 * returns { text, tone }. `tone` picks the banner colour (see TONE_STYLES).
 *
 * ctx = { result, reveal, settings, players, youId }
 *   result: this player's entry from reveal.results,
 *           e.g. { result: "wrong", delta: 0, lives: 1, out: false }
 */

export const TONE_STYLES = {
  correct: "bg-neon-lime/15 text-neon-lime",
  impossible: "bg-neon-pink/20 text-neon-pink animate-shake",
  wrong: "bg-white/10 text-white/80",
  timeout: "bg-white/10 text-white/70",
  frozen: "bg-neon-cyan/10 text-neon-cyan",
  gold: "bg-neon-gold/20 text-neon-gold",
};

// Round 1: every outcome maps straight to one message.
const QUALIFIER = {
  correct: ({ result }) => `Correct! +${result.delta}`,
  wrong: () => "Wrong answer, no points.",
  timeout: () => "Too slow! No answer.",
  frozen: () => "You were frozen for this one.",
  impossible: ({ reveal }) =>
    reveal.spared ? "Everyone went impossible! −100, but nobody is frozen." : "IMPOSSIBLE! −100 and frozen for the next question.",
};

function qualifierMessage(ctx) {
  const r = ctx.result.result;
  return { text: QUALIFIER[r](ctx), tone: r };
}

// Round 3: lives matter, so the order of these checks is the rules.
function finalMessage({ result, reveal }) {
  const r = result.result;
  if (r === "correct") return { text: `Correct! +${result.delta}`, tone: r };
  if (reveal.spared) return { text: "That would have knocked out everyone left, so nobody goes!", tone: r };
  if (r === "impossible") return { text: "IMPOSSIBLE! You're out of The Final.", tone: r };

  const lead = r === "wrong" ? "Wrong answer" : "Too slow";
  const text = result.out ? `${lead}, and that was your last life. You're out!` : `${lead}: you lose a life (${result.lives} left).`;
  return { text, tone: r };
}

// Jackpot: what you see depends on your role, then on your answer.
const JACKPOT_ROLES = {
  // The champion who gambled.
  gambler: ({ result, reveal, settings, thief }) => {
    if (result.result === "correct") return { text: `You won ${money(settings.jackpot)}, and the crown is yours!`, tone: "gold" };
    if (thief) {
      const lead = result.result === "impossible" ? "IMPOSSIBLE!" : "Wrong!";
      return { text: `${lead} ${thief.name} stole your crown.`, tone: result.result };
    }
    return { text: "You lost the money, but nobody could steal your crown.", tone: result.result };
  },

  // The player who stole the crown.
  thief: () => ({ text: "You stole the crown!", tone: "gold" }),

  // Everyone else who answered.
  rival: ({ result, reveal, gambler, thief }) => {
    const rival = {
      correct: () => (reveal.jackpotWon ? `Correct, but ${gambler?.name} got it too. No steal.` : `Correct, but ${thief?.name} was faster.`),
      impossible: () => "IMPOSSIBLE! Enjoy your dunce hat.",
      wrong: () => "Wrong answer. No steal for you.",
      timeout: () => "Too slow! No answer.",
    };
    return { text: rival[result.result](), tone: result.result };
  },
};

function jackpotMessage(ctx) {
  const { reveal, players, youId } = ctx;
  const byId = (id) => players.find((p) => p.id === id);
  const role = youId === reveal.previousChampion ? "gambler" : youId === reveal.stolenBy ? "thief" : "rival";
  return JACKPOT_ROLES[role]({ ...ctx, gambler: byId(reveal.previousChampion), thief: byId(reveal.stolenBy) });
}

const ROUNDS = { r1: qualifierMessage, final: finalMessage, jackpot: jackpotMessage };

/** `kind` is the round: "r1", "final" or "jackpot". */
export function resultMessage(kind, ctx) {
  return ROUNDS[kind](ctx);
}
