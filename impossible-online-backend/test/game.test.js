const test = require("node:test");
const assert = require("node:assert");
const { Room } = require("../game/Room");
const { QuestionBank, fromDbRows } = require("../game/questionBank");

const bank = new QuestionBank();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makeRoom() {
  const room = new Room({ code: "TEST", bank, timingScale: 0.01 });
  room.timings.botMinDelay = 5;
  return room;
}

async function until(fn, timeout = 20000) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeout) throw new Error("timed out");
    await wait(5);
  }
}

test("built-in question bank is well formed", () => {
  const texts = new Set();
  for (const q of bank.qualifiers) {
    const opts = [q.correct, ...q.wrong, q.impossible];
    assert.strictEqual(new Set(opts).size, opts.length, `duplicate option in: ${q.text}`);
    assert.ok(!texts.has(q.text), `duplicate question: ${q.text}`);
    assert.ok(q.why && q.why.length > 10, `missing 'why' for: ${q.text}`);
    texts.add(q.text);
  }
  for (const g of bank.grids) {
    const name = g.lead;
    assert.ok(g.lead.endsWith("…") && g.ask.startsWith("…"), `question halves should join with …: ${name}`);
    assert.strictEqual(g.tiles.length, 9, name);
    assert.strictEqual(g.tiles.filter((t) => t.impossible).length, 5, name);
    assert.strictEqual(g.tiles.filter((t) => t.correct).length, 1, name);
    assert.ok(g.tiles.every((t) => !(t.correct && t.impossible)), name);
    assert.ok(g.tiles.filter((t) => t.impossible).every((t) => t.why), `every impossible tile needs a why: ${name}`);
    assert.strictEqual(new Set(g.tiles.map((t) => t.text)).size, 9, name);
  }
  assert.ok(bank.qualifiers.filter((q) => q.hard).length >= 10);
});

test("database rows are normalised", () => {
  const { qualifiers, grids } = fromDbRows(
    [{ id: 1, question_text: "Q?", correct_answer: "A", wrong_answers: "{B,C}", impossible_answer: "X" }],
    [
      { id: 2, question: "Which…", question_reveal: "…is it?", correct_answer: "b", answer_1: "a", impossible_1: true, answer_2: "b", answer_3: "c", answer_4: "d" },
      { id: 3, question: "Old style row with no second half", answer_1: "a", impossible_1: true, answer_2: "b", answer_3: "c", answer_4: "d" },
    ]
  );
  assert.deepStrictEqual(qualifiers[0].wrong, ["B", "C"]);
  assert.strictEqual(grids.length, 1, "grids without a second half are skipped");
  assert.strictEqual(grids[0].tiles.filter((t) => t.correct).length, 1);
});

test("answers are hidden until the reveal", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Alice", socketId: "s1" });
  room.addBot("human-token-1");
  room.start("human-token-1");
  await until(() => room.phase === "r1_question");
  const view = room.viewFor("human-token-1");
  const json = JSON.stringify(view);
  assert.deepStrictEqual(Object.keys(view.question).sort(), ["hard", "options", "text"], "answer key leaked");
  assert.strictEqual(view.reveal, null);
  assert.strictEqual(view.question.options.length, 3);
  assert.ok(!json.includes("human-token-1"), "secret token leaked");
  room.destroy();
});

test("impossible answer costs points and freezes you for the next question", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Alice", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bob", socketId: "s2" });
  room.start("human-token-1");
  await until(() => room.phase === "r1_question");
  room.answer("human-token-1", room.question.impossible);
  room.answer("human-token-2", room.question.correct);
  await until(() => room.phase === "r1_reveal");
  const alice = room.players.get("human-token-1");
  const bob = room.players.get("human-token-2");
  assert.strictEqual(alice.score, -100);
  assert.ok(room.reveal.why, "reveal should explain why the answer was impossible");
  assert.ok(bob.score >= 100);
  await until(() => room.phase === "r1_question");
  assert.strictEqual(alice.frozen, true);
  assert.ok(room.answer("human-token-1", room.question.correct).error);
  room.destroy();
});

test("a full game with bots reaches a champion and a prize", async () => {
  for (let run = 0; run < 5; run++) {
    const room = makeRoom();
    room.settings.qualifierQuestions = 4;
    room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
    for (let i = 0; i < 4; i++) room.addBot("human-token-1");
    assert.ok(room.start("human-token-1").ok);
    const seen = new Set();
    await until(() => {
      seen.add(room.phase);
      return room.phase === "game_over";
    });
    for (const phase of ["r1_question", "r1_summary", "grid_play", "grid_ask", "grid_reveal", "final_question", "jackpot_decision"]) {
      assert.ok(seen.has(phase), `never reached ${phase}`);
    }
    const view = room.viewFor("human-token-1");
    assert.ok(view.champion);
    assert.strictEqual(view.standings[0], view.champion);
    assert.ok(view.prize !== null);
    assert.ok(room.playAgain("human-token-1").ok);
    assert.strictEqual(room.phase, "lobby");
    room.destroy();
  }
});

test("grid: find impossibles, then answer the revealed second half", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "A", socketId: "s1" });
  room.join({ token: "human-token-2", name: "B", socketId: "s2" });
  room.start("human-token-1");
  await until(() => room.phase === "grid_play");
  const tiles = room.grid.tiles;
  const idx = (fn) => tiles.map((t, i) => (fn(t) ? i : -1)).filter((i) => i >= 0);
  const imp = idx((t) => t.impossible);
  const wrong = idx((t) => !t.impossible && !t.correct);
  const right = idx((t) => t.correct)[0];

  // Part one: the second half of the question is hidden.
  assert.strictEqual(room.viewFor("human-token-1").grid.ask, null);
  const before1 = room.players.get("human-token-1").score;
  const before2 = room.players.get("human-token-2").score;
  room.gridPick("human-token-1", imp[0]);
  room.gridPick("human-token-1", imp[1]);
  room.gridBank("human-token-1");
  room.gridPick("human-token-2", imp[0]);
  room.gridPick("human-token-2", wrong[0]);
  assert.strictEqual(room.players.get("human-token-2").grid.status, "bust");

  // Part two: question revealed, everyone picks one answer (busted players too).
  await until(() => room.phase === "grid_ask");
  assert.ok(room.viewFor("human-token-2").grid.ask.startsWith("…"));
  assert.ok(room.gridAnswer("human-token-1", imp[0]).error, "can't pick a tile you know is impossible");
  assert.ok(room.gridAnswer("human-token-1", right).ok);
  assert.ok(room.gridAnswer("human-token-2", right).ok);
  await until(() => room.phase === "grid_reveal");
  assert.strictEqual(room.players.get("human-token-1").score - before1, 200 + 200, "2 tiles + correct answer");
  assert.strictEqual(room.players.get("human-token-2").score - before2, 200, "bust, but correct answer still counts");
  assert.strictEqual(room.pot, 200 + 200 + 200);
  assert.strictEqual(room.viewFor("human-token-1").reveal.correct, tiles[right].text);
  room.destroy();
});

test("reconnecting keeps your place; lobby drops absent players", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "A", socketId: "s1" });
  room.join({ token: "human-token-2", name: "B", socketId: "s2" });
  room.disconnect("human-token-1");
  assert.strictEqual(room.hostId, room.players.get("human-token-2").id, "host should migrate");
  room.join({ token: "human-token-1", socketId: "s3" });
  assert.strictEqual(room.players.size, 2);
  room.disconnect("human-token-2");
  await wait(room.timings.lobbyDisconnectGrace + 30);
  assert.strictEqual(room.players.size, 1);
  room.destroy();
});

test("pausing freezes only the clock: players can still answer", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Guest", socketId: "s2" });
  room.start("human-token-1");
  await until(() => room.phase === "r1_question");
  assert.ok(room.pause("human-token-2").error, "only the host can pause");
  assert.ok(room.pause("human-token-1").ok);
  const view = room.viewFor("human-token-2");
  assert.strictEqual(view.paused, true);
  assert.ok(view.pausedRemaining > 0);
  assert.strictEqual(view.canAnswer, true, "answering stays open while paused");
  assert.ok(room.answer("human-token-2", room.question.correct).ok);
  await wait(room.answerWindow() * 3);
  assert.strictEqual(room.phase, "r1_question", "time must not run out while paused");
  assert.ok(room.resume("human-token-1").ok);
  assert.strictEqual(room.paused, false);
  await until(() => room.phase === "r1_reveal");
  assert.ok(room.players.get("human-token-2").score >= 100);
  room.destroy();
});

test("if everyone answers while paused, the game carries on", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Guest", socketId: "s2" });
  room.start("human-token-1");
  await until(() => room.phase === "r1_question");
  room.pause("human-token-1");
  room.answer("human-token-1", room.question.correct);
  room.answer("human-token-2", room.question.options.find((o) => o !== room.question.correct && o !== room.question.impossible));
  assert.strictEqual(room.paused, false);
  await until(() => room.phase === "r1_reveal");
  room.destroy();
});

test("pace stretches every timer and can change mid-game", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.addBot("human-token-1");
  assert.ok(room.updateSettings("human-token-1", { pace: 7 }).error);
  room.updateSettings("human-token-1", { pace: 2 });
  room.start("human-token-1");
  assert.strictEqual(room.phaseDuration, room.timings.intro * 2);
  assert.ok(room.updateSettings("human-token-1", { pace: 3 }).ok, "pace can change mid-game");
  assert.ok(room.updateSettings("human-token-1", { qualifierQuestions: 3 }).ok);
  assert.strictEqual(room.settings.qualifierQuestions, 10, "other settings stay locked mid-game");
  await until(() => room.phase === "r1_question");
  assert.strictEqual(room.phaseDuration, room.settings.answerTime * 1000 * 0.01 * 3);
  room.destroy();
});

test("audience: spectators play along and make predictions without affecting the game", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Ace", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.start("human-token-1");
  await until(() => room.phase === "r1_question");

  // Joins mid-game, so watches from the audience.
  room.join({ token: "human-token-3", name: "Cal", socketId: "s3" });
  const cal = room.players.get("human-token-3");
  const ace = room.players.get("human-token-1");
  assert.strictEqual(cal.status, "spectator");
  assert.ok(room.answer("human-token-3", room.question.correct).error, "audience can't answer for real");
  assert.ok(room.predictChampion("human-token-1", ace.id).error, "contestants can't predict");
  assert.ok(room.predictChampion("human-token-3", ace.id).ok);
  assert.strictEqual(room.viewFor("human-token-2").backing[ace.id], 1);

  const wrongOf = () => room.question.options.find((o) => o !== room.question.correct && o !== room.question.impossible);
  let playedAlong = 0;
  let lockedChecked = false;
  await until(() => {
    const ph = room.phase;
    if (ph === "r1_question" || ph === "final_question") {
      if (!ace.answer) room.answer("human-token-1", room.question.correct);
      const bea = room.players.get("human-token-2");
      if (bea.status === "playing" && !bea.answer) room.answer("human-token-2", wrongOf());
      if (!cal.predict.answer && room.audienceAnswer("human-token-3", room.question.correct).ok) playedAlong++;
      if (ph === "final_question" && !lockedChecked) {
        assert.ok(room.predictChampion("human-token-3", ace.id).error, "picks lock once The Final starts");
        lockedChecked = true;
      }
    } else if (ph === "grid_play" && !cal.predict.gridCall) {
      assert.ok(room.predictGrid("human-token-3", ace.id).ok);
      room.gridBank("human-token-1");
      room.gridBank("human-token-2");
    } else if (ph === "jackpot_decision" && room.champion) {
      if (!cal.predict.jackpotCall) assert.ok(room.predictJackpot("human-token-3", false).ok);
      room.jackpotDecision("human-token-1", false);
    }
    return room.phase === "game_over";
  }, 30000);

  assert.strictEqual(room.champion, ace.id);
  assert.ok(lockedChecked);
  assert.strictEqual(cal.predict.championResult, "won");
  assert.strictEqual(cal.predict.jackpotResult, "won");
  assert.ok(playedAlong >= 4);
  // 300 champion + 100 jackpot call + 50 per correct play-along (grid call scores nothing: nobody found a tile)
  assert.strictEqual(cal.predict.points, 300 + 100 + 50 * playedAlong);
  assert.strictEqual(cal.score, 0, "audience points never touch the real score");
  assert.strictEqual(room.viewFor("human-token-1").bestPredictor, cal.id);
  room.destroy();
});

test("audience: knocked-out bots join in and grid calls pay the top finder", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  for (let i = 0; i < 4; i++) room.addBot("human-token-1");
  room.start("human-token-1");
  // The host answers perfectly so that a bot is the one knocked out.
  await until(() => {
    if (room.phase === "r1_question" && !room.players.get("human-token-1").answer) {
      room.answer("human-token-1", room.question.correct);
    }
    return room.phase === "grid_play";
  });
  const audienceBots = room.list.filter((p) => p.isBot && p.status === "out");
  assert.ok(audienceBots.length >= 1);
  assert.ok(audienceBots.every((b) => b.predict.champion), "knocked-out bots back a champion");
  assert.ok(audienceBots.every((b) => b.predict.gridCall), "and call the grid");
  await until(() => room.phase === "grid_reveal");
  const { topFinders } = room.reveal;
  for (const b of audienceBots) {
    assert.strictEqual(b.predict.gridResult, topFinders.includes(b.predict.gridCall) ? "won" : "lost");
  }
  room.destroy();
});
