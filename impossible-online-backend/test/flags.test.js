const test = require("node:test");
const assert = require("node:assert");
const { Pool } = require("pg");
const { Room } = require("../game/Room");
const { QuestionBank } = require("../game/questionBank");
const { FlagStore, toMarkdown } = require("../db/flags");

// Storing flagged questions. The database tests need a THROWAWAY Postgres
// database (the question_flags table in it is dropped and recreated):
//   TEST_DATABASE_URL=postgres://... npm test
// Without TEST_DATABASE_URL they're skipped.
const DB_URL = process.env.TEST_DATABASE_URL;
const bank = new QuestionBank();
const quiet = (fn) => async (...a) => {
  const log = console.log;
  console.log = (...m) => (m[0] === "[flag]" || String(m[0]).startsWith("🚩") ? null : log(...m));
  try {
    return await fn(...a);
  } finally {
    console.log = log;
  }
};

/** A room with two players, on the reveal of its first question. */
function roomAtReveal(onFlag) {
  const room = new Room({ code: "TEST", bank, timingScale: 0.01, onFlag });
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.start("human-token-1");
  for (let i = 0; i < 20 && room.phase !== "r1_reveal"; i++) room.skip("human-token-1");
  assert.strictEqual(room.phase, "r1_reveal");
  return room;
}

test(
  "each flag is handed on for storage, with who, why and which game",
  quiet(() => {
    const seen = [];
    const room = roomAtReveal((f) => seen.push(f));
    room.flagQuestion("human-token-2", "too_easy");
    assert.strictEqual(seen.length, 1);
    const f = seen[0];
    assert.strictEqual(f.reason, "too_easy");
    assert.strictEqual(f.playerName, "Bea");
    assert.strictEqual(f.playerId, room.players.get("human-token-2").id, "the public id");
    assert.ok(!JSON.stringify(f).includes("human-token-2"), "never the player's secret token");
    assert.strictEqual(f.gameId, room.gameId);
    assert.strictEqual(f.text, room.question.text);
    assert.strictEqual(f.answer, room.question.correct);
    assert.deepStrictEqual(f.impossible, [room.question.impossible]);
    assert.notStrictEqual(new Room({ code: "TEST", bank }).gameId, room.gameId, "every room session gets its own id");
    room.destroy();
  })
);

test("without a database, saving quietly does nothing", async () => {
  const store = new FlagStore(null);
  assert.strictEqual(await store.init(), false);
  assert.strictEqual(await store.save({}), false);
  assert.strictEqual(await store.report(), null);
});

test(
  "an unreachable database doesn't break anything",
  quiet(async () => {
    const pool = new Pool({ connectionString: "postgres://nobody@127.0.0.1:1/none", connectionTimeoutMillis: 500 });
    const warn = console.warn;
    const warnings = [];
    console.warn = (m) => warnings.push(m);
    try {
      const store = new FlagStore(pool);
      assert.strictEqual(await store.init(), false);
      assert.strictEqual(await store.save({ id: "x" }), false, "saving is skipped, not thrown");
      assert.match(warnings[0], /Could not set up flag storage/);
    } finally {
      console.warn = warn;
      await pool.end();
    }
  })
);

test(
  "flags are saved to the database and read back most-flagged first",
  { skip: !DB_URL && "set TEST_DATABASE_URL to a throwaway Postgres database to run this" },
  quiet(async () => {
    const pool = new Pool({ connectionString: DB_URL });
    try {
      await pool.query("DROP TABLE IF EXISTS question_flags");
      const store = new FlagStore(pool);
      assert.strictEqual(await store.init(), true);
      assert.strictEqual(await store.init(), true, "safe to run on every start");
      const saves = [];
      const save = (f) => saves.push(store.save(f));

      // Game 1: Bea flags, changes her mind, and Host flags too.
      const room1 = roomAtReveal(save);
      const q1 = room1.question.text;
      room1.flagQuestion("human-token-2", "too_easy");
      room1.flagQuestion("human-token-2", "not_impossible");
      room1.flagQuestion("human-token-1", "not_impossible");
      await Promise.all(saves);
      let rows = (await pool.query("SELECT * FROM question_flags")).rows;
      assert.strictEqual(rows.length, 2, "changing a reason updates the row, it doesn't add one");
      assert.ok(rows.every((r) => r.reason === "not_impossible"));

      // Game 2, a new room session: someone flags the same question, and another one.
      const room2 = roomAtReveal(save);
      room2.question = { ...room1.question }; // the same question comes up again
      room2.flagQuestion("human-token-2", "wrong");
      const other = { ...room1.question, id: "local-q-other", text: "Another question?", correct: "Yes", impossible: "Purple" };
      room2.question = other;
      room2.flagQuestion("human-token-1", "too_easy");
      await Promise.all(saves);
      room1.destroy();
      room2.destroy();

      const report = await store.report();
      assert.strictEqual(report.length, 2);
      const [top, second] = report;
      assert.strictEqual(top.text, q1, "most-flagged first");
      assert.strictEqual(top.count, 3);
      assert.strictEqual(top.games, 2, "flagged in two different games");
      assert.deepStrictEqual(
        top.reasons.map((r) => [r.label, r.names.length]),
        [["Impossible one isn't", 2], ["Something's wrong", 1]]
      );
      assert.strictEqual(second.text, "Another question?");
      assert.strictEqual(second.count, 1);

      // Only recent flags.
      await pool.query("UPDATE question_flags SET flagged_at = now() - interval '30 days' WHERE question_text = $1", [q1]);
      const recent = await store.report({ since: new Date(Date.now() - 7 * 86400000) });
      assert.deepStrictEqual(recent.map((q) => q.text), ["Another question?"]);

      const md = toMarkdown(report);
      assert.match(md, /^- \[ \] \*\*/);
      assert.match(md, /Impossible one isn't ×2 \(.*\), in 2 games/);
    } finally {
      await pool.end();
    }
  })
);
