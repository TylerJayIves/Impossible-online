const test = require("node:test");
const assert = require("node:assert");
const { Room } = require("../game/Room");
const { QuestionBank } = require("../game/questionBank");

// The host choosing categories (#32).
const bank = new QuestionBank();
const CATEGORIES = require("../data/categories.json");
const TOPICS = require("../data/topics.json");
const topicsOf = (...ids) => CATEGORIES.filter((c) => ids.includes(c.id)).flatMap((c) => Object.keys(c.topics));

function newRoom() {
  const room = new Room({ code: "TEST", bank, timingScale: 0.01 });
  room.join({ token: "host-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "guest-token-2", name: "Bea", socketId: "s2" });
  return room;
}

/** Plays a whole game by skipping every screen, recording each question and grid. */
function playThrough(room) {
  const asked = [];
  const grids = [];
  for (let i = 0; i < 400 && room.phase !== "game_over"; i++) {
    if (["r1_question", "final_question", "jackpot_question"].includes(room.phase) && asked[asked.length - 1]?.text !== room.question.text) {
      const q = bank.qualifiers.find((x) => x.id === room.question.id);
      asked.push(q);
      // Keep the Final going: the host answers right, the guest wrong.
      if (room.phase === "final_question") {
        room.answer("host-token-1", room.question.correct);
        room.answer("guest-token-2", room.question.correct);
      }
    }
    if (room.phase === "grid_play" && grids[grids.length - 1]?.id !== room.grid.id) grids.push(bank.grids.find((x) => x.id === room.grid.id));
    // Only the champion can decide; the other call is simply refused.
    if (room.phase === "jackpot_decision") ["host-token-1", "guest-token-2"].forEach((t) => room.jackpotDecision(t, true));
    room.skip("host-token-1");
  }
  return { asked, grids };
}

test("every question and grid in the bank has a topic that belongs to a category", () => {
  const inCategories = new Set(CATEGORIES.flatMap((c) => Object.keys(c.topics)));
  assert.deepStrictEqual([...inCategories].sort(), [...TOPICS].sort(), "categories cover every topic exactly");
  for (const q of bank.qualifiers) assert.ok(inCategories.has(q.topic), `${q.text} has topic ${q.topic}`);
  for (const g of bank.grids) assert.ok(inCategories.has(g.topic), `${g.lead} has topic ${g.topic}`);
});

test("by default every category is in play", () => {
  const room = newRoom();
  assert.strictEqual(room.settings.topics, null);
  const view = room.viewFor("guest-token-2");
  assert.strictEqual(view.categories.length, CATEGORIES.length);
  assert.ok(view.categoryCheck.ok);
  room.destroy();
});

test("the host picks topics: guests can't, empty picks are refused, all topics means no filter", () => {
  const room = newRoom();
  assert.ok(room.updateSettings("guest-token-2", { topics: ["sitcoms"] }).error);
  assert.match(room.updateSettings("host-token-1", { topics: [] }).error, /at least one/);
  assert.match(room.updateSettings("host-token-1", { topics: ["not-a-topic"] }).error, /at least one/);
  room.updateSettings("host-token-1", { topics: ["movies", "sitcoms", "made-up"] });
  assert.deepStrictEqual(room.settings.topics, ["sitcoms", "movies"], "unknown topics dropped, kept in category order");
  room.updateSettings("host-token-1", { topics: TOPICS });
  assert.strictEqual(room.settings.topics, null, "every topic chosen is the same as no filter");
  room.destroy();
});

test("a game with chosen categories only asks questions and grids from them", () => {
  const room = newRoom();
  const chosen = topicsOf("tv-film", "places");
  room.updateSettings("host-token-1", { topics: chosen, gridRounds: 3 });
  assert.ok(room.start("host-token-1").ok);
  const { asked, grids } = playThrough(room);
  assert.strictEqual(room.phase, "game_over");
  assert.ok(asked.length >= 12, `${asked.length} questions asked`);
  for (const q of asked) assert.ok(chosen.includes(q.topic), `"${q.text}" is ${q.topic}`);
  assert.strictEqual(grids.length, 3);
  for (const g of grids) assert.ok(chosen.includes(g.topic), `grid "${g.lead}" is ${g.topic}`);
  assert.strictEqual(new Set(asked.map((q) => q.id)).size, asked.length, "no question repeats within a game");
  room.destroy();
});

test("picks too thin for the settings block the start, with a reason", () => {
  const room = newRoom();
  room.updateSettings("host-token-1", { topics: topicsOf("history") });
  let check = room.viewFor("host-token-1").categoryCheck;
  assert.strictEqual(check.ok, false);
  assert.match(check.reason, /2 grids, and this game has 3/);
  assert.match(room.start("host-token-1").error, /Add a category, or choose fewer grids/);
  assert.strictEqual(room.phase, "lobby");

  room.updateSettings("host-token-1", { gridRounds: 2 });
  assert.ok(room.categoryCheck().ok, "fewer grids fixes it");

  room.updateSettings("host-token-1", { topics: ["crafting"], gridRounds: 1 });
  check = room.categoryCheck();
  assert.strictEqual(check.ok, false);
  const crafting = bank.qualifiers.filter((q) => q.topic === "crafting").length;
  assert.ok(crafting < 21, "crafting alone is too thin for a default game");
  assert.match(check.reason, new RegExp(`${crafting} questions, and this game needs about 21`));
  room.destroy();
});

test("a long Final that drains the chosen topics borrows from the rest instead of repeating", () => {
  const used = new Set();
  const avoid = new Set();
  const few = bank.qualifiers.filter((q) => q.topic === "crafting").length;
  const draws = Array.from({ length: few + 4 }, () => bank.drawQualifier(used, { topics: ["crafting"], avoid }));
  assert.strictEqual(draws.slice(0, few).filter((q) => q.topic === "crafting").length, few, "every crafting question comes first");
  assert.ok(draws.slice(few).every((q) => q.topic !== "crafting"), "then it borrows");
  assert.strictEqual(new Set(draws.map((q) => q.id)).size, draws.length, "and never repeats within the game");
});

test("in a later game, the chosen topics repeat before anything off-topic is used", () => {
  const used = new Set();
  const topic = "crafting";
  const few = bank.qualifiers.filter((q) => q.topic === topic).length;
  // Game 1 uses every crafting question.
  const game1 = new Set();
  for (let i = 0; i < few; i++) bank.drawQualifier(used, { topics: [topic], avoid: game1 });
  // Game 2 gets crafting questions again, not other topics.
  const game2 = new Set();
  const again = Array.from({ length: few }, () => bank.drawQualifier(used, { topics: [topic], avoid: game2 }));
  assert.ok(again.every((q) => q.topic === topic));
});
