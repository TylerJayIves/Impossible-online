// Creates the tables and copies the built-in questions into Postgres.
// Usage: DATABASE_URL=... npm run db:seed
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { pool } = require("../db");

async function main() {
  if (!pool) throw new Error("Set DATABASE_URL first.");
  await pool.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));
  const questions = require("../data/questions.json");
  const grids = require("../data/grids.json");
  let added = 0;
  for (const q of questions) {
    const r = await pool.query(
      `INSERT INTO questions (question_text, correct_answer, wrong_answers, impossible_answer, impossible_reason, hard)
       SELECT $1, $2, $3, $4, $5, $6 WHERE NOT EXISTS (SELECT 1 FROM questions WHERE question_text = $1)`,
      [q.q, q.correct, [].concat(q.wrong), q.impossible, q.why || null, !!q.hard]
    );
    added += r.rowCount;
  }
  for (const g of grids) {
    const tiles = [
      [g.correct, false, null],
      ...g.possible.map((t) => [t, false, null]),
      ...Object.entries(g.impossible).map(([t, why]) => [t, true, why]),
    ];
    const cols = ["question_reveal", "correct_answer"];
    const vals = [g.lead, g.ask, g.correct];
    tiles.forEach(([t, imp, why], i) => {
      cols.push(`answer_${i + 1}`, `impossible_${i + 1}`, `impossible_reason_${i + 1}`);
      vals.push(t, imp, why);
    });
    const params = vals.map((_, i) => `$${i + 1}`);
    const r = await pool.query(
      `INSERT INTO grid_questions (question, ${cols.join(", ")})
       SELECT ${params.join(", ")} WHERE NOT EXISTS (SELECT 1 FROM grid_questions WHERE question = $1)`,
      vals
    );
    added += r.rowCount;
  }
  console.log(`Seeded ${added} new rows.`);
  await pool.end();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
