const test = require("node:test");
const assert = require("node:assert");
const { Room } = require("../game/Room");
const { QuestionBank } = require("../game/questionBank");

// How many grids a game has.
const bank = new QuestionBank();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 20000) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeout) throw new Error("timed out");
    await wait(5);
  }
}

test("the host can choose 1 to 9 grids, and the default stays 3", () => {
  const room = new Room({ code: "TEST", bank, timingScale: 0.01 });
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  assert.strictEqual(room.settings.gridRounds, 3);
  assert.deepStrictEqual(room.viewFor("human-token-1").settingLimits.gridRounds, [1, 9]);
  room.updateSettings("human-token-1", { gridRounds: 9 });
  assert.strictEqual(room.settings.gridRounds, 9);
  room.updateSettings("human-token-1", { gridRounds: 12 });
  assert.strictEqual(room.settings.gridRounds, 9, "capped at 9");
  room.updateSettings("human-token-1", { gridRounds: "7" });
  assert.strictEqual(room.settings.gridRounds, 7, "a typed number arrives as text and still works");
  room.updateSettings("human-token-1", { gridRounds: 0 });
  assert.strictEqual(room.settings.gridRounds, 1, "at least 1");
  room.destroy();
});

test("a 9-grid game plays 9 different grids", async () => {
  const room = new Room({ code: "TEST", bank, timingScale: 0.01 });
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.updateSettings("human-token-1", { gridRounds: 9, qualifierQuestions: 3 });
  room.start("human-token-1");
  const grids = [];
  await until(() => {
    if (room.phase === "grid_play" && grids[grids.length - 1] !== room.grid.id) {
      grids.push(room.grid.id);
      assert.strictEqual(room.viewFor("human-token-2").progress.gridTotal, 9);
    }
    if (room.phase !== "lobby" && room.phase !== "game_over") room.skip("human-token-1");
    return room.phase.startsWith("final");
  });
  assert.strictEqual(grids.length, 9);
  assert.strictEqual(new Set(grids).size, 9, "no grid repeats within a game");
  room.destroy();
});

test("Round 1's answer clock is set by Pace alone, and the lobby gets each setting's default", () => {
  const room = new Room({ code: "TEST", bank, timingScale: 1 });
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.updateSettings("human-token-1", { answerTime: 29 });
  assert.strictEqual(room.settings.answerTime, 15, "there's no separate answer-time setting to contradict Pace");
  const view = room.viewFor("human-token-1");
  assert.ok(!("answerTime" in view.settingLimits));
  assert.strictEqual(view.settingDefaults.qualifierQuestions, 10);
  assert.strictEqual(view.settingDefaults.gridRounds, 3);
  assert.strictEqual(view.settingDefaults.pace, 1);
  assert.strictEqual(room.answerWindow(), 15000, "15 seconds at Normal");
  room.updateSettings("human-token-1", { pace: 2 });
  assert.strictEqual(room.answerWindow(), 30000, "Slow doubles it to 30 seconds");
  room.destroy();
});
