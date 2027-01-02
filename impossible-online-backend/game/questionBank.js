const path = require("path");
const fs = require("fs");

const DATA_DIR = path.join(__dirname, "..", "data");

/**
 * Normalised shapes used by the game engine:
 *   Qualifier: { id, text, correct, wrong: [..], impossible, why, hard }
 *   Grid:      { id, lead, ask, tiles: [{ text, impossible, correct, why }] }
 *
 * A grid is a two-part question. Players first see only the `lead`
 * ("Which term used in the game of chess…") and hunt the 5 impossible
 * tiles. Then the `ask` is revealed ("…refers to one piece attacking two
 * pieces at once?") and they pick the single correct tile.
 */
function loadLocal() {
  const qualifiers = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "questions.json"), "utf8")
  ).map((q, i) => ({
    id: `local-q${i}`,
    text: q.q,
    correct: q.correct,
    wrong: [].concat(q.wrong),
    impossible: q.impossible,
    why: q.why || null,
    hard: !!q.hard,
    topic: q.topic || "general",
  }));

  const grids = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "grids.json"), "utf8")
  ).map((g, i) => ({
    id: `local-g${i}`,
    lead: g.lead,
    ask: g.ask,
    topic: g.topic || "general",
    tiles: [
      { text: g.correct, impossible: false, correct: true, why: null },
      ...g.possible.map((text) => ({ text, impossible: false, correct: false, why: null })),
      ...Object.entries(g.impossible).map(([text, why]) => ({ text, impossible: true, correct: false, why })),
    ],
  }));

  return { qualifiers, grids };
}

/** Converts rows from the original Postgres schema into the normalised shape. */
function fromDbRows(questionRows, gridRows) {
  const qualifiers = questionRows
    .filter((r) => r.question_text && r.correct_answer && r.impossible_answer)
    .map((r) => {
      let wrong = r.wrong_answers;
      if (typeof wrong === "string") {
        try {
          wrong = JSON.parse(wrong);
        } catch {
          wrong = wrong.replace(/^\{|\}$/g, "").split(",");
        }
      }
      wrong = [].concat(wrong || []).filter(Boolean);
      return {
        id: `db-q${r.id}`,
        text: r.question_text,
        correct: r.correct_answer,
        wrong: wrong.length ? wrong : [],
        impossible: r.impossible_answer,
        why: r.impossible_reason || null,
        hard: !!r.hard,
        topic: r.topic || "general",
      };
    })
    .filter((q) => q.wrong.length > 0);

  const grids = gridRows
    .map((r) => {
      const tiles = [];
      for (let i = 1; i <= 9; i++) {
        const text = r[`answer_${i}`];
        if (text) {
          tiles.push({
            text,
            impossible: !!r[`impossible_${i}`],
            correct: !!r.correct_answer && text === r.correct_answer,
            why: r[`impossible_reason_${i}`] || null,
          });
        }
      }
      return { id: `db-g${r.id}`, lead: r.question, ask: r.question_reveal, tiles, topic: r.topic || "general" };
    })
    // Needs both halves of the question and exactly one correct, possible tile.
    .filter(
      (g) =>
        g.ask &&
        g.tiles.length >= 4 &&
        g.tiles.some((t) => t.impossible) &&
        g.tiles.filter((t) => t.correct && !t.impossible).length === 1
    );

  return { qualifiers, grids };
}

class QuestionBank {
  constructor() {
    const local = loadLocal();
    this.qualifiers = local.qualifiers;
    this.grids = local.grids;
    this.source = "built-in";
  }

  /** Pulls questions from Postgres (if DATABASE_URL is set) and merges them in. */
  async loadFromDatabase(pool) {
    if (!pool) return;
    try {
      const [q, g] = await Promise.all([
        pool.query("SELECT * FROM questions"),
        pool.query("SELECT * FROM grid_questions"),
      ]);
      const db = fromDbRows(q.rows, g.rows);
      const seenText = new Set(this.qualifiers.map((x) => x.text.toLowerCase()));
      const seenCat = new Set(this.grids.map((x) => `${x.lead} ${x.ask}`.toLowerCase()));
      db.qualifiers.forEach((x) => {
        if (!seenText.has(x.text.toLowerCase())) this.qualifiers.push(x);
      });
      db.grids.forEach((x) => {
        if (!seenCat.has(`${x.lead} ${x.ask}`.toLowerCase())) this.grids.push(x);
      });
      this.source = "built-in + database";
      console.log(
        `📚 Loaded ${db.qualifiers.length} questions and ${db.grids.length} grids from the database`
      );
    } catch (err) {
      // 42P01: the tables don't exist, e.g. a database used only for flagged questions.
      if (err.code === "42P01") console.log("📚 No question tables in the database (run npm run db:seed to add them). Using built-in questions.");
      else console.warn(`⚠️  Could not load questions from the database (${err.message}). Using built-in questions only.`);
    }
  }

  stats() {
    return { qualifiers: this.qualifiers.length, grids: this.grids.length, source: this.source };
  }

  /**
   * Draws a question. `used` is a Set owned by the room (every question this
   * room has seen); `avoid` holds this game's questions, which never repeat.
   * `hard`: hard only; `notHard`: ordinary only. `topics`: the host's topics
   * (null for all).
   *
   * Preference, best first: a fresh question in the topics and of the wanted
   * kind; fresh in the topics, any kind; one in the topics seen in an EARLIER
   * game (the host chose few topics, so it repeats before going off-topic);
   * and only if this game has used every question in its topics, a fresh one
   * from any topic. The room checks before starting that its topics have
   * enough, so the last step is a safety net for a long Final.
   */
  drawQualifier(used, { hard = false, notHard = false, topics = null, avoid = null } = {}) {
    const wanted = (q) => (hard ? q.hard : notHard ? !q.hard : true);
    const inTopics = (q) => !topics || topics.includes(q.topic);
    const notThisGame = (q) => !avoid || !avoid.has(q.id);
    const steps = [
      (q) => inTopics(q) && !used.has(q.id) && wanted(q),
      (q) => inTopics(q) && !used.has(q.id),
      (q) => inTopics(q) && notThisGame(q) && wanted(q),
      (q) => inTopics(q) && notThisGame(q),
      (q) => !used.has(q.id) && wanted(q),
      (q) => !used.has(q.id),
    ];
    let pool = [];
    for (const step of steps) {
      pool = this.qualifiers.filter(step);
      if (pool.length) break;
    }
    if (!pool.length) {
      // Out of everything: forget history and start again.
      this.qualifiers.forEach((q) => used.delete(q.id));
      pool = this.qualifiers.filter((q) => notThisGame(q));
      if (!pool.length) pool = this.qualifiers;
    }
    const q = pool[Math.floor(Math.random() * pool.length)];
    used.add(q.id);
    avoid?.add(q.id);
    return q;
  }

  /** Draws a grid, with the same preferences as drawQualifier. */
  drawGrid(used, { topics = null, avoid = null } = {}) {
    const inTopics = (g) => !topics || topics.includes(g.topic);
    const notThisGame = (g) => !avoid || !avoid.has(g.id);
    const steps = [(g) => inTopics(g) && !used.has(g.id), (g) => inTopics(g) && notThisGame(g), (g) => !used.has(g.id)];
    let pool = [];
    for (const step of steps) {
      pool = this.grids.filter(step);
      if (pool.length) break;
    }
    if (!pool.length) {
      this.grids.forEach((g) => used.delete(g.id));
      pool = this.grids.filter((g) => notThisGame(g));
      if (!pool.length) pool = this.grids;
    }
    const g = pool[Math.floor(Math.random() * pool.length)];
    used.add(g.id);
    avoid?.add(g.id);
    return g;
  }

  /** How many questions (and hard ones) and grids each topic has. */
  topicCounts() {
    const counts = {};
    const of = (t) => (counts[t] = counts[t] || { questions: 0, hard: 0, grids: 0 });
    for (const q of this.qualifiers) {
      of(q.topic).questions++;
      if (q.hard) of(q.topic).hard++;
    }
    for (const g of this.grids) of(g.topic).grids++;
    return counts;
  }

}

module.exports = { QuestionBank, fromDbRows, loadLocal };
