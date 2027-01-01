const test = require("node:test");
const assert = require("node:assert");

// The /api/flags endpoint behind the /flags page. Needs a THROWAWAY Postgres
// database for the last test: TEST_DATABASE_URL=postgres://... npm test
const DB_URL = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = DB_URL || "";
delete process.env.ADMIN_KEY;
const { server, flagStore, rooms } = require("../server");

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
test.after(async () => {
  await new Promise((r) => server.close(r));
  await flagStore.pool?.end();
});
const get = (key) => fetch(`${base}/api/flags`, { headers: key ? { authorization: `Bearer ${key}` } : {} });

test("switched off until the server has an ADMIN_KEY", async () => {
  const res = await get("anything");
  assert.strictEqual(res.status, 404);
  assert.match((await res.json()).error, /ADMIN_KEY/);
});

test("needs the right key", async () => {
  process.env.ADMIN_KEY = "correct-horse-battery-staple";
  try {
    assert.strictEqual((await get()).status, 401, "no key");
    assert.strictEqual((await get("wrong")).status, 401, "wrong key");
    assert.strictEqual((await get("correct-horse-battery-stapl")).status, 401, "almost the key");
  } finally {
    delete process.env.ADMIN_KEY;
  }
});

test("without a database it says flags aren't being saved", { skip: !!DB_URL && "a database is connected" }, async () => {
  process.env.ADMIN_KEY = "k3y";
  try {
    const res = await get("k3y");
    assert.strictEqual(res.status, 503);
    assert.match((await res.json()).error, /DATABASE_URL/);
  } finally {
    delete process.env.ADMIN_KEY;
  }
});

test(
  "with the right key, lists what players flagged in a real game",
  { skip: !DB_URL && "set TEST_DATABASE_URL to a throwaway Postgres database to run this" },
  async () => {
    const log = console.log;
    console.log = () => {};
    try {
      await flagStore.pool.query("DROP TABLE IF EXISTS question_flags");
      assert.ok(await flagStore.init());
      const room = rooms.create();
      room.join({ token: "human-token-1", name: "Host", socketId: null });
      room.join({ token: "human-token-2", name: "Bea", socketId: null });
      room.start("human-token-1");
      for (let i = 0; i < 20 && room.phase !== "r1_reveal"; i++) room.skip("human-token-1");
      room.flagQuestion("human-token-2", "not_impossible");
      const text = room.question.text;
      for (let i = 0; i < 50; i++) {
        const { rows } = await flagStore.pool.query("SELECT count(*)::int AS n FROM question_flags");
        if (rows[0].n) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      room.destroy();
      process.env.ADMIN_KEY = "k3y";
      const res = await get("k3y");
      assert.strictEqual(res.status, 200);
      const { flags } = await res.json();
      assert.strictEqual(flags.length, 1);
      assert.strictEqual(flags[0].text, text);
      assert.deepStrictEqual(flags[0].reasons[0].names, ["Bea"]);
      assert.ok(!JSON.stringify(flags).includes("human-token"), "no secret tokens in the report");
      const recent = await (await fetch(`${base}/api/flags?days=1`, { headers: { authorization: "Bearer k3y" } })).json();
      assert.strictEqual(recent.flags.length, 1);
    } finally {
      console.log = log;
      delete process.env.ADMIN_KEY;
    }
  }
);
