const test = require("node:test");
const assert = require("node:assert");
const { Room } = require("../game/Room");
const { QuestionBank } = require("../game/questionBank");

// How questions are chosen: Round 1's difficulty ramp and the bank's fallbacks.
const bank = new QuestionBank();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function makeRoom() {
  return new Room({ code: "TEST", bank, timingScale: 0.01 });
}
async function until(fn, timeout = 20000) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeout) throw new Error("timed out");
    await wait(5);
  }
}

test("the Qualifier gets harder as it goes: ordinary questions first, hard ones at the end", async () => {
  const hardAt = (total) => Array.from({ length: total }, (_, i) => Room.qualifierIsHard(i + 1, total));
  assert.deepStrictEqual(hardAt(10), [false, false, false, false, false, false, true, true, true, true]);
  assert.deepStrictEqual(hardAt(8), [false, false, false, false, false, true, true, true]);
  assert.deepStrictEqual(hardAt(3), [false, false, true]);

  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.start("human-token-1");
  const seen = [];
  await until(() => {
    if (room.phase === "r1_question") {
      seen.push(room.question.hard);
      room.skip("human-token-1");
    }
    return room.phase === "r1_summary";
  });
  assert.deepStrictEqual(seen, hardAt(10), "questions 1-6 are ordinary, 7-10 are hard");
  room.destroy();
});

test("drawing a kind of question falls back to any fresh one when that kind runs out", () => {
  const used = new Set(bank.qualifiers.filter((q) => q.hard).map((q) => q.id));
  const q = bank.drawQualifier(used, { hard: true });
  assert.ok(q && !q.hard, "no hard questions left, so an ordinary one");
  const used2 = new Set(bank.qualifiers.filter((q) => !q.hard).map((q) => q.id));
  assert.ok(bank.drawQualifier(used2, { notHard: true }).hard, "no ordinary ones left, so a hard one");
});
