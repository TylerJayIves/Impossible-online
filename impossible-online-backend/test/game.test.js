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

/** Plays a game with scripted answers until it ends. `answers(room, player)` returns a choice or null. */
async function playOut(room, { answers, onPhase = () => {} } = {}) {
  await until(() => {
    onPhase(room);
    if (["r1_question", "final_question"].includes(room.phase)) {
      for (const p of room.list) {
        if (!p.isBot && !p.answer && room.eligibleToAnswer(p)) {
          const choice = answers(room, p);
          if (choice) room.answer(p.token, choice);
        }
      }
    } else if (room.phase === "grid_play") {
      for (const p of room.playing()) if (!p.isBot && p.grid?.status === "playing") room.gridBank(p.token);
    } else if (room.phase === "jackpot_decision" && room.champion) {
      room.jackpotDecision(room.byId(room.champion).token, false);
    }
    return room.phase === "game_over";
  }, 30000);
}

const wrongOf = (room) => room.question.options.find((o) => o !== room.question.correct && o !== room.question.impossible);

test("survival: nobody is knocked out before The Final, and lives follow the standings", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  const tokens = ["human-token-1", "human-token-2", "human-token-3", "human-token-4", "human-token-5", "human-token-6"];
  tokens.forEach((t, i) => room.join({ token: t, name: `P${i + 1}`, socketId: `s${i}` }));
  room.start(tokens[0]);
  // P1 and P2 answer correctly; P3 and P4 answer wrongly; P5 and P6 pick impossible answers.
  const plan = { "human-token-1": "correct", "human-token-2": "correct", "human-token-3": "wrong", "human-token-4": "wrong" };
  await until(() => {
    if (room.phase === "r1_question") {
      for (const t of tokens) {
        const p = room.players.get(t);
        if (p.answer || !room.eligibleToAnswer(p)) continue;
        const kind = plan[t] || "impossible";
        room.answer(t, kind === "correct" ? room.question.correct : kind === "wrong" ? wrongOf(room) : room.question.impossible);
      }
    } else if (room.phase === "grid_play") {
      tokens.forEach((t) => room.gridBank(t));
    }
    return room.phase === "final_intro";
  });
  assert.ok(room.list.every((p) => p.status === "playing"), "everyone reaches The Final");
  await until(() => room.phase === "final_question");
  const lives = tokens.map((t) => room.players.get(t).lives);
  assert.deepStrictEqual(lives.slice(0, 2), [3, 3], "top third get 3 lives");
  assert.deepStrictEqual(lives.slice(2, 4), [2, 2], "middle third get 2");
  assert.deepStrictEqual(lives.slice(4), [1, 1], "bottom third get 1");
  assert.deepStrictEqual(room.livesFor(room.list.slice(0, 2)), { [room.list[0].id]: 3, [room.list[1].id]: 2 }, "2 players: 3 and 2");
  room.destroy();
});

test("survival: wrong answers cost a life, impossible knocks you out, last one standing wins", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Ace", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.join({ token: "human-token-3", name: "Cal", socketId: "s3" });
  room.start("human-token-1");
  const ace = room.players.get("human-token-1");
  const bea = room.players.get("human-token-2");
  const cal = room.players.get("human-token-3");

  await playOut(room, {
    answers: (r, p) => {
      // Qualifier: Ace top, Bea middle (wrong), Cal bottom (impossible), so lives are 3 / 2 / 1.
      if (r.phase === "r1_question") return p === ace ? r.question.correct : p === bea ? wrongOf(r) : r.question.impossible;
      if (p === ace) return r.question.correct; // always right
      if (p === cal) return r.question.impossible; // out on the first Final question
      return wrongOf(r); // Bea loses a life each question
    },
    onPhase: (r) => {
      if (r.phase === "final_reveal" && r.finalIndex === 1) {
        assert.strictEqual(cal.status, "out", "impossible knocks you out whatever your lives");
        assert.strictEqual(r.reveal.results[bea.id].livesLost, 1, "wrong answer costs one life");
        assert.strictEqual(r.reveal.results[ace.id].delta, 100);
      }
    },
  });
  assert.strictEqual(room.champion, ace.id);
  assert.strictEqual(bea.lives, 0);
  assert.ok(bea.outAt > cal.outAt, "Bea lasted longer than Cal");
  assert.deepStrictEqual(room.standings(), [ace.id, bea.id, cal.id], "standings follow how long you lasted");
  room.destroy();
});

test("survival: a question that would knock out everyone left spares them all", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Ace", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.start("human-token-1");
  await until(() => {
    if (room.phase === "grid_play") ["human-token-1", "human-token-2"].forEach((t) => room.gridBank(t));
    return room.phase === "final_question";
  });
  room.answer("human-token-1", room.question.impossible);
  room.answer("human-token-2", room.question.impossible);
  await until(() => room.phase === "final_reveal");
  assert.strictEqual(room.reveal.spared, true);
  assert.ok(room.list.every((p) => p.status === "playing" && p.lives > 0), "nobody goes");
  room.destroy();
});

test("survival: after the question cap, the highest score still standing wins", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Ace", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.start("human-token-1");
  const ace = room.players.get("human-token-1");
  await playOut(room, {
    answers: (r, p) => (r.phase === "r1_question" ? (p === ace ? r.question.correct : wrongOf(r)) : r.question.correct),
  });
  assert.strictEqual(room.finalIndex, 15, "Final stops at the cap");
  assert.strictEqual(room.champion, ace.id, "Ace had the higher score");
  room.destroy();
});

test("audience: spectators play along and back a champion, worth more the earlier they pick", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Ace", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.join({ token: "human-token-4", name: "Dee", socketId: "s4" }); // scripted, so the result is fixed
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
  assert.strictEqual(cal.predict.championValue, 200, "3 contestants = 2 rivals = 200");
  assert.strictEqual(room.viewFor("human-token-2").backing[ace.id], 1);

  let playedAlong = 0;
  await playOut(room, {
    answers: (r, p) => (p === ace ? r.question.correct : r.question.impossible),
    onPhase: (r) => {
      if (["r1_question", "final_question", "jackpot_question"].includes(r.phase) && !cal.predict.answer) {
        if (r.audienceAnswer("human-token-3", r.question.correct).ok) playedAlong++;
      }
      if (r.phase === "grid_play" && !cal.predict.gridCall) assert.ok(r.predictGrid("human-token-3", ace.id).ok);
      if (r.phase === "jackpot_decision" && !cal.predict.jackpotCall) assert.ok(r.predictJackpot("human-token-3", false).ok);
    },
  });

  assert.strictEqual(room.champion, ace.id);
  assert.strictEqual(cal.predict.championResult, "won");
  assert.strictEqual(cal.predict.jackpotResult, "won");
  assert.ok(playedAlong >= 4);
  const gridPoints = cal.predict.gridResult === "won" ? 100 : 0;
  assert.strictEqual(cal.predict.points, 200 + 100 + gridPoints + 50 * playedAlong);
  assert.strictEqual(cal.score, 0, "audience points never touch the real score");
  assert.strictEqual(room.viewFor("human-token-1").bestPredictor, cal.id);
  assert.ok(room.predictChampion("human-token-3", ace.id).error, "picks close once there's a champion");
  room.destroy();
});

test("audience: players knocked out of The Final join in, and bots back a champion", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  for (let i = 0; i < 4; i++) room.addBot("human-token-1");
  room.start("human-token-1");
  let sawAudience = false;
  const shouldHavePicked = new Set(); // bots knocked out while there was still a choice of champion
  await playOut(room, {
    answers: (r) => r.question.impossible, // the host goes out on the first Final question
    onPhase: (r) => {
      const host = r.players.get("human-token-1");
      if (r.phase === "final_question" && host.status === "out" && r.playing().length > 1) {
        const view = r.viewFor("human-token-1");
        assert.strictEqual(view.audience.isAudience, true);
        assert.strictEqual(view.audience.canPickChampion, true);
        sawAudience = true;
      }
      if (r.phase === "final_reveal" && r.playing().length > 1) {
        r.list.filter((b) => b.isBot && b.status === "out").forEach((b) => shouldHavePicked.add(b));
      }
    },
  });
  assert.ok(sawAudience || room.playing().length <= 1, "host became audience during The Final");
  for (const b of shouldHavePicked) {
    assert.ok(b.predict.champion && b.predict.championResult, `${b.name} should have backed a champion`);
  }
  room.destroy();
});

/** Ace wins The Final and gambles; resolves once the jackpot question is showing. */
async function reachJackpot(room, names) {
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  names.forEach((n, i) => room.join({ token: `human-token-${i + 1}`, name: n, socketId: `s${i}` }));
  room.start("human-token-1");
  const ace = room.players.get("human-token-1");
  await until(() => {
    if (["r1_question", "final_question"].includes(room.phase)) {
      for (const p of room.list) {
        if (p.answer || !room.eligibleToAnswer(p)) continue;
        room.answer(p.token, p === ace ? room.question.correct : room.phase === "r1_question" ? wrongOf(room) : room.question.impossible);
      }
    } else if (room.phase === "grid_play") {
      room.list.forEach((p) => room.gridBank(p.token));
    } else if (room.phase === "jackpot_decision") {
      assert.strictEqual(room.champion, ace.id);
      room.jackpotDecision(ace.token, true);
    }
    return room.phase === "jackpot_question";
  });
  return ace;
}

test("jackpot: if the champion gambles and misses, the fastest correct answer steals the crown", async () => {
  const room = makeRoom();
  const ace = await reachJackpot(room, ["Ace", "Bea", "Cal", "Dee"]);
  const [bea, cal, dee] = ["human-token-2", "human-token-3", "human-token-4"].map((t) => room.players.get(t));
  room.join({ token: "human-token-9", name: "Eve", socketId: "s9" }); // spectator
  assert.ok(room.answer("human-token-9", room.question.correct).error, "spectators can't steal");
  assert.ok(room.audienceAnswer("human-token-9", room.question.correct).ok, "but can play along");
  assert.strictEqual(room.viewFor("human-token-3").canAnswer, true, "knocked-out players can answer");

  room.answer(cal.token, room.question.correct);
  await wait(15);
  room.answer(dee.token, room.question.correct);
  room.answer(bea.token, room.question.impossible);
  room.answer(ace.token, wrongOf(room));
  await until(() => room.phase === "jackpot_reveal");

  assert.strictEqual(room.reveal.stolenBy, cal.id, "Cal was faster than Dee");
  assert.strictEqual(room.champion, cal.id);
  assert.strictEqual(room.prize, 0);
  assert.strictEqual(bea.dunce, true, "impossible answer earns a dunce hat");
  assert.strictEqual(cal.dunce, false);
  await until(() => room.phase === "game_over");
  const standings = room.standings();
  assert.deepStrictEqual(standings.slice(0, 2), [cal.id, ace.id], "thief first, dethroned champion second");
  assert.strictEqual(room.viewFor("human-token-1").crownedChampion, ace.id);
  room.destroy();
});

test("jackpot: a correct champion wins the money and keeps the crown", async () => {
  const room = makeRoom();
  const ace = await reachJackpot(room, ["Ace", "Bea"]);
  room.answer("human-token-2", room.question.correct); // faster, but there's nothing to steal
  room.answer(ace.token, room.question.correct);
  await until(() => room.phase === "jackpot_reveal");
  assert.strictEqual(room.reveal.jackpotWon, true);
  assert.strictEqual(room.reveal.stolenBy, null);
  assert.strictEqual(room.champion, ace.id);
  assert.strictEqual(room.prize, room.settings.jackpot);
  room.destroy();
});

test("jackpot: if nobody else gets it right, the champion keeps the crown but not the money", async () => {
  const room = makeRoom();
  const ace = await reachJackpot(room, ["Ace", "Bea"]);
  room.answer("human-token-2", wrongOf(room));
  room.answer(ace.token, room.question.impossible);
  await until(() => room.phase === "jackpot_reveal");
  assert.strictEqual(room.reveal.stolenBy, null);
  assert.strictEqual(room.champion, ace.id);
  assert.strictEqual(room.prize, 0);
  assert.strictEqual(ace.dunce, true, "champions can be dunces too");
  room.destroy();
});

test("host skip: waiting screens move on, questions end with the answers so far", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Guest", socketId: "s2" });
  room.start("human-token-1");
  assert.strictEqual(room.phase, "r1_intro");
  assert.ok(room.skip("human-token-2").error, "only the host can skip");
  assert.strictEqual(room.viewFor("human-token-2").canSkip, false);
  assert.strictEqual(room.viewFor("human-token-1").canSkip, true);
  assert.ok(room.skip("human-token-1").ok);
  assert.strictEqual(room.phase, "r1_question", "intro skipped");
  assert.strictEqual(room.viewFor("human-token-1").skipEndsQuestion, true);

  room.answer("human-token-2", room.question.correct);
  assert.ok(room.skip("human-token-1").ok);
  assert.strictEqual(room.phase, "r1_reveal", "question ended early");
  assert.ok(room.players.get("human-token-2").score >= 100, "answers given so far still count");
  assert.strictEqual(room.reveal.results[room.players.get("human-token-1").id].result, "timeout");

  room.pause("human-token-1");
  assert.ok(room.skip("human-token-1").ok, "skipping works while paused");
  assert.strictEqual(room.paused, false);
  room.destroy();
});

test("host skip can't make the champion's jackpot decision for them", async () => {
  const room2 = makeRoom();
  room2.settings.qualifierQuestions = 3;
  room2.settings.gridRounds = 1;
  room2.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room2.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room2.start("human-token-1");
  await until(() => {
    const p = room2.players.get("human-token-1");
    if (["r1_question", "final_question"].includes(room2.phase) && !p.answer && room2.eligibleToAnswer(p)) {
      room2.answer(p.token, room2.question.correct);
    }
    if (room2.phase === "grid_play") ["human-token-1", "human-token-2"].forEach((t) => room2.gridBank(t));
    return room2.phase === "jackpot_decision";
  });
  assert.ok(room2.skip("human-token-1").error);
  assert.strictEqual(room2.phase, "jackpot_decision");
  room2.destroy();
});

test("kick: the host can remove players mid-game, and they can't rejoin", async () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Troll", socketId: "s2" });
  room.join({ token: "human-token-3", name: "Cal", socketId: "s3" });
  room.start("human-token-1");
  await until(() => room.phase === "r1_question");
  const troll = room.players.get("human-token-2");
  assert.ok(room.kick("human-token-3", troll.id).error, "only the host can kick");
  assert.ok(room.kick("human-token-1", room.players.get("human-token-1").id).error, "the host can't kick themselves");
  const res = room.kick("human-token-1", troll.id);
  assert.ok(res.ok);
  assert.strictEqual(res.kickedSocketId, "s2");
  assert.ok(!room.players.has("human-token-2"));
  assert.ok(room.feed.some((f) => f.text === "Troll was removed by the host"));
  assert.match(room.join({ token: "human-token-2", name: "Troll", socketId: "s9" }).error, /removed you/);

  // The remaining players carry on: both answering ends the question.
  room.answer("human-token-1", room.question.correct);
  room.answer("human-token-3", room.question.correct);
  await until(() => room.phase === "r1_reveal");
  room.destroy();
});

test("kick: someone removed in the lobby can't rejoin either", () => {
  const room = makeRoom();
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Troll", socketId: "s2" });
  assert.ok(room.kick("human-token-1", room.players.get("human-token-2").id).ok);
  assert.match(room.join({ token: "human-token-2", name: "Troll again", socketId: "s3" }).error, /removed you/);
  room.destroy();
});

test("kick: removing a finalist can crown the last one standing; the champion can't be kicked", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.join({ token: "human-token-3", name: "Cal", socketId: "s3" });
  room.start("human-token-1");
  await until(() => {
    if (room.phase === "grid_play") ["human-token-1", "human-token-2", "human-token-3"].forEach((t) => room.gridBank(t));
    return room.phase === "final_question";
  });
  // The host knocks themselves out with an impossible answer, then removes the others one by one.
  room.answer("human-token-1", room.question.impossible);
  room.answer("human-token-2", room.question.correct);
  room.answer("human-token-3", room.question.correct);
  await until(() => room.phase === "final_question" && room.finalIndex === 2);
  assert.strictEqual(room.players.get("human-token-1").status, "out");
  room.kick("human-token-1", room.players.get("human-token-3").id);
  await until(() => room.phase === "jackpot_decision");
  const bea = room.players.get("human-token-2");
  assert.strictEqual(room.champion, bea.id, "last one standing is crowned");
  assert.match(room.kick("human-token-1", bea.id).error, /champion/);
  room.destroy();
});

test("stream view: only the host gets the key, and it never shows anyone's picks", async () => {
  const room = makeRoom();
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  const key = room.viewFor("human-token-1").streamKey;
  assert.ok(key && key.length >= 16, "the host gets a stream key");
  assert.strictEqual(room.viewFor("human-token-2").streamKey, null, "other players don't");
  assert.strictEqual(room.viewForStream().streamKey, null, "the stream view doesn't carry it either");
  assert.ok(room.isStreamKey(key));
  assert.ok(!room.isStreamKey("wrong") && !room.isStreamKey(undefined) && !room.isStreamKey(key.replace(/./, "x")));

  room.start("human-token-1");
  await until(() => room.phase === "r1_question");
  room.answer("human-token-1", room.question.correct);
  let s = room.viewForStream();
  assert.strictEqual(s.youId, null);
  assert.strictEqual(s.myAnswer, null, "the host's answer isn't on the stream");
  assert.strictEqual(s.canAnswer, false);
  assert.strictEqual(s.audience, null);
  assert.ok(!JSON.stringify(s.players).includes(room.question.correct), "no player's choice leaks through the scoreboard");
  assert.strictEqual(s.players.find((p) => p.name === "Host").answered, true, "it can still show who has answered");

  await until(() => {
    if (room.phase === "r1_question") ["human-token-1", "human-token-2"].forEach((t) => room.answer(t, room.question.correct));
    return room.phase === "grid_play";
  });
  const tile = room.grid.tiles.findIndex((t) => t.impossible);
  room.gridPick("human-token-1", tile);
  s = room.viewForStream();
  assert.ok(s.grid.tiles.every((t) => !t.picked && t.impossible === null), "the host's grid picks aren't on the stream");
  assert.strictEqual(s.grid.mine, null);
  room.destroy();
});

test("flagging: players flag a question at its reveal, and the host gets the session's list", async () => {
  const room = makeRoom();
  room.settings.qualifierQuestions = 3;
  room.settings.gridRounds = 1;
  room.join({ token: "human-token-1", name: "Host", socketId: "s1" });
  room.join({ token: "human-token-2", name: "Bea", socketId: "s2" });
  room.join({ token: "human-token-3", name: "Cal", socketId: "s3" });
  room.addBot("human-token-1");
  const log = console.log;
  const logged = [];
  console.log = (...a) => (a[0] === "[flag]" ? logged.push(a[1]) : log(...a));
  try {
    room.start("human-token-1");
    await until(() => room.phase === "r1_question");
    assert.strictEqual(room.viewFor("human-token-2").flag, null, "can't flag before the reveal");
    assert.ok(room.flagQuestion("human-token-2", "too_easy").error);
    room.skip("human-token-1");
    assert.strictEqual(room.phase, "r1_reveal");
    const text = room.question.text;
    assert.ok(room.flagQuestion("human-token-2", "nonsense").error, "reasons are checked");
    assert.ok(room.flagQuestion("human-token-2", "too_easy").ok);
    assert.ok(room.flagQuestion("human-token-2", "not_impossible").ok, "flagging again changes the reason");
    assert.ok(room.flagQuestion("human-token-3", "not_impossible").ok);
    assert.strictEqual(room.viewFor("human-token-2").flag.mine, "not_impossible");
    assert.strictEqual(room.viewFor("human-token-1").flag.mine, null);
    const bot = [...room.players.values()].find((p) => p.isBot);
    assert.ok(room.flagQuestion(bot.token, "too_easy").error, "bots don't flag");
    assert.strictEqual(logged.length, 3, "each flag is logged");
    assert.match(logged[0], new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 20)));
    assert.strictEqual(room.viewForStream().flag, null, "the stream view can't flag");

    // A grid can be flagged at its reveal too.
    await until(() => {
      if (room.phase === "r1_question" || room.phase === "final_question") room.skip("human-token-1");
      if (room.phase === "grid_play") ["human-token-1", "human-token-2", "human-token-3"].forEach((t) => room.gridBank(t));
      return room.phase === "grid_reveal";
    });
    assert.ok(room.flagQuestion("human-token-3", "wrong").ok);

    // The host's list: only in the lobby and at game over, most-flagged first.
    assert.strictEqual(room.viewFor("human-token-1").flagReport, null);
    await until(() => {
      if (["final_question", "jackpot_question", "jackpot_decision"].includes(room.phase)) room.skip("human-token-1");
      return room.phase === "game_over";
    });
    const report = room.viewFor("human-token-1").flagReport;
    assert.strictEqual(room.viewFor("human-token-2").flagReport, null, "only the host gets the list");
    assert.strictEqual(report.length, 2);
    assert.strictEqual(report[0].text, text);
    assert.strictEqual(report[0].count, 2);
    assert.deepStrictEqual(report[0].reasons, [{ reason: "not_impossible", label: "Impossible one isn't", names: ["Bea", "Cal"] }]);
    assert.strictEqual(report[1].kind, "grid");
    assert.strictEqual(report[1].impossible.length, 5);

    room.playAgain("human-token-1");
    assert.strictEqual(room.viewFor("human-token-1").flagReport.length, 2, "the list lasts across Play again");
  } finally {
    console.log = log;
    room.destroy();
  }
});
