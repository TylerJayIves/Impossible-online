/**
 * Permanent storage for questions players flag at the reveal.
 *
 * One row per player, per question, per game: flagging again in the same
 * game changes the reason instead of adding a row. Saving never blocks or
 * breaks a game: it runs in the background and only logs failures.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS question_flags (
  id BIGSERIAL PRIMARY KEY,
  flagged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  game_id TEXT NOT NULL,          -- one room's session; room codes get reused, this doesn't
  room_code TEXT NOT NULL,
  player_id TEXT NOT NULL,        -- the player's public id, never their secret token
  player_name TEXT NOT NULL,
  reason TEXT NOT NULL,           -- not_impossible | too_easy | wrong
  kind TEXT NOT NULL,             -- question | grid
  question_id TEXT NOT NULL,
  question_text TEXT NOT NULL,    -- what players saw; grouping uses this, since ids shift when questions are added
  answer TEXT,
  impossible TEXT[] NOT NULL DEFAULT '{}',
  UNIQUE (game_id, question_id, player_id)
);
CREATE INDEX IF NOT EXISTS question_flags_text ON question_flags (kind, question_text);
`;

const REASON_LABELS = {
  not_impossible: "Impossible one isn't",
  too_easy: "Too easy",
  wrong: "Something's wrong",
};

class FlagStore {
  constructor(pool) {
    this.pool = pool;
    this.ready = false;
  }

  /** Creates the table if needed. Safe to run on every start. */
  async init({ quiet = false } = {}) {
    if (!this.pool) return false;
    try {
      await this.pool.query(SCHEMA);
      this.ready = true;
      if (!quiet) console.log("🚩 Flagged questions will be saved to the database");
    } catch (err) {
      console.warn(`⚠️  Could not set up flag storage (${err.message}). Flags will only be logged.`);
    }
    return this.ready;
  }

  /** Saves a flag in the background. Returns the promise so tests can wait for it. */
  save(flag) {
    if (!this.ready) return Promise.resolve(false);
    return this.pool
      .query(
        `INSERT INTO question_flags
           (game_id, room_code, player_id, player_name, reason, kind, question_id, question_text, answer, impossible)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (game_id, question_id, player_id)
         DO UPDATE SET reason = EXCLUDED.reason, player_name = EXCLUDED.player_name, flagged_at = now()`,
        [flag.gameId, flag.room, flag.playerId, flag.playerName, flag.reason, flag.kind, flag.id, flag.text, flag.answer, flag.impossible]
      )
      .then(() => true)
      .catch((err) => {
        console.warn(`⚠️  Could not save a flag (${err.message})`);
        return false;
      });
  }

  /**
   * Every flagged question, most-flagged first, in the same shape as the
   * host's in-game list. `since` (a Date) limits it to recent flags.
   */
  async report({ since = null } = {}) {
    if (!this.ready) return null;
    const { rows } = await this.pool.query(
      `SELECT kind, question_text, reason,
              array_agg(player_name ORDER BY flagged_at) AS names,
              count(*)::int AS count,
              min(flagged_at) AS first_flagged,
              max(flagged_at) AS last_flagged
         FROM question_flags
        WHERE $1::timestamptz IS NULL OR flagged_at >= $1
        GROUP BY kind, question_text, reason`,
      [since]
    );
    const games = await this.pool.query(
      `SELECT kind, question_text, count(DISTINCT game_id)::int AS games
         FROM question_flags
        WHERE $1::timestamptz IS NULL OR flagged_at >= $1
        GROUP BY kind, question_text`,
      [since]
    );
    const gamesFor = new Map(games.rows.map((r) => [`${r.kind}\n${r.question_text}`, r.games]));
    // The answers as most recently seen, in case a question was edited between games.
    const latest = await this.pool.query(
      `SELECT DISTINCT ON (kind, question_text) kind, question_text, answer, impossible
         FROM question_flags
        WHERE $1::timestamptz IS NULL OR flagged_at >= $1
        ORDER BY kind, question_text, flagged_at DESC`,
      [since]
    );
    const latestFor = new Map(latest.rows.map((r) => [`${r.kind}\n${r.question_text}`, r]));
    const byQuestion = new Map();
    for (const r of rows) {
      const key = `${r.kind}\n${r.question_text}`;
      if (!byQuestion.has(key)) {
        byQuestion.set(key, {
          id: key,
          kind: r.kind,
          text: r.question_text,
          answer: latestFor.get(key)?.answer ?? null,
          impossible: latestFor.get(key)?.impossible ?? [],
          count: 0,
          games: gamesFor.get(key) || 1,
          firstFlagged: r.first_flagged,
          lastFlagged: r.last_flagged,
          reasons: [],
        });
      }
      const q = byQuestion.get(key);
      q.count += r.count;
      if (r.first_flagged < q.firstFlagged) q.firstFlagged = r.first_flagged;
      if (r.last_flagged > q.lastFlagged) q.lastFlagged = r.last_flagged;
      q.reasons.push({ reason: r.reason, label: REASON_LABELS[r.reason] || r.reason, names: r.names });
    }
    const list = [...byQuestion.values()];
    for (const q of list) q.reasons.sort((a, b) => b.names.length - a.names.length);
    return list.sort((a, b) => b.count - a.count || b.lastFlagged - a.lastFlagged);
  }
}

/** The report as a markdown checklist, ready to paste into a GitHub issue. */
function toMarkdown(list) {
  return list
    .map((f) => {
      const reasons = f.reasons.map((r) => `${r.label} ×${r.names.length} (${[...new Set(r.names)].join(", ")})`).join("; ");
      const impossible = f.kind === "grid" ? f.impossible.join(", ") : f.impossible[0];
      const where = f.games > 1 ? `, in ${f.games} games` : "";
      return `- [ ] ${f.kind === "grid" ? "**Grid:** " : ""}**${f.text}** (answer: ${f.answer}; impossible: ${impossible})\n  - ${reasons}${where}`;
    })
    .join("\n");
}

module.exports = { FlagStore, SCHEMA, REASON_LABELS, toMarkdown };
