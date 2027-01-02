const crypto = require("crypto");

/**
 * One game room. The server is the single source of truth: clients only send
 * intents (answer, pick a tile, bank...) and receive a personalised snapshot
 * of the state via `onChange`. Correct/impossible answers never leave the
 * server until the reveal phase.
 *
 * Game flow (modelled on the BBC quiz show):
 *   lobby
 *   → Round 1  "Qualifier": everyone answers; 3 options per question: one
 *              right, one wrong, one IMPOSSIBLE. Impossible = -100 and frozen
 *              out of the next question. Nobody is knocked out.
 *   → Round 2  "The Grid": a two-part question over 9 tiles. Part one shows
 *              only the first half ("Which chess term…"): find the 5
 *              impossible tiles one by one, £100 each to the prize pot. Pick
 *              a possible one and you bust, losing that grid's haul. Bank any
 *              time. Part two reveals the second half ("…means attacking two
 *              pieces at once?"): pick the one correct tile for a bonus.
 *              Everyone plays every grid; nobody is knocked out.
 *   → Round 3  "The Final": a survival round for everyone. Lives come
 *              from the standings (3, 2 or 1). A wrong answer or no answer
 *              costs a life; an impossible answer knocks you out instantly.
 *              Last one standing is the champion.
 *   → Jackpot  The champion takes the pot (and keeps the crown) or gambles
 *              on one hard question for the jackpot. Everyone else in the
 *              game answers it too: if the champion gets it wrong, the
 *              fastest correct answer steals the crown. Picking the
 *              impossible answer earns a dunce hat.
 *   → game_over
 */

const DEFAULT_SETTINGS = {
  qualifierQuestions: 10,
  answerTime: 15, // seconds per Round 1 answer at Normal pace; hosts change it with Pace
  gridRounds: 3,
  jackpot: 10000,
  pace: 1, // multiplies every screen and answer clock (see PACES)
  topics: null, // the host's chosen topics, or null for every topic
};

// Normal, Relaxed, Slow, Very slow
const PACES = [1, 1.5, 2, 3];
const PACE_NAMES = ["Normal", "Relaxed", "Slow", "Very slow"];

const SETTING_LIMITS = {
  qualifierQuestions: [3, 20],
  gridRounds: [1, 9],
};

const BASE_TIMINGS = {
  intro: 5000,
  reveal: 5500,
  summary: 8000,
  gridPlay: 45000,
  gridAsk: 20000, // picking the correct answer once the second half is revealed
  gridReveal: 9000,
  finalAnswer: 12000,
  finalReveal: 5000,
  jackpotDecision: 25000,
  jackpotAnswer: 20000,
  jackpotReveal: 8000,
  earlyAdvance: 1200,
  lobbyDisconnectGrace: 20000,
  botMinDelay: 1500,
};

const MAX_PLAYERS = 12;
// The host picks from these categories, or from individual topics inside them.
const CATEGORIES = require("../data/categories.json");
const ALL_TOPICS = CATEGORIES.flatMap((c) => Object.keys(c.topics));
// Questions a game needs beyond Round 1: about 10 for the Final, plus the jackpot.
// The Final can run longer; if it drains the host's topics, it borrows from the rest.
const QUESTIONS_AFTER_ROUND_1 = 11;
const FINAL_MAX_QUESTIONS = 15; // after this, the highest score still standing wins
const FINAL_CORRECT_POINTS = 100;
const MAX_LIVES = 3;
const GRID_TILE_POINTS = 100;
const GRID_TILE_PRIZE = 100;
const PERFECT_GRID_BONUS = 250;
const GRID_ANSWER_POINTS = 200;
const GRID_ANSWER_PRIZE = 200;

// Audience predictions (players who are knocked out, plus spectators).
// These points have their own leaderboard and never affect the real game.
const AUDIENCE = {
  championPerRival: 100, // backed the champion: 100 for every rival still in the game when you picked
  playAlong: 50, // answered a question correctly while watching
  playAlongImpossible: -50,
  gridCall: 100, // called who finds the most impossible tiles in a grid
  jackpotCall: 100, // called whether the champion takes the money or gambles
};

const AVATARS = ["🦊", "🐼", "🐸", "🦁", "🐙", "🦄", "🐯", "🐨", "🐵", "🦉", "🐲", "🐧"];
const BOT_NAMES = ["Robo Rick", "Quizbot", "Ada", "Chip", "Sparky", "Turing", "Nova", "Pixel", "Echo", "Byte"];

const QUESTION_PHASES = ["r1_question", "final_question", "jackpot_question"];
const REVEAL_PHASES = ["r1_reveal", "final_reveal", "jackpot_reveal"];
// Why a player can flag a question at its reveal.
const FLAG_REASONS = {
  not_impossible: "Impossible one isn't",
  too_easy: "Too easy",
  wrong: "Something's wrong",
};

const rand = (min, max) => min + Math.random() * (max - min);
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function cleanName(name) {
  return String(name || "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
}

class Room {
  constructor({ code, bank, onChange, onFlag, timingScale = 1 }) {
    this.code = code;
    // Secret for the host's stream view link. Only the host's snapshot carries it.
    this.streamKey = crypto.randomBytes(12).toString("base64url");
    // Questions players flagged at the reveal. Kept across Play again, so the
    // host gets the whole session's list. Key: question id.
    this.flags = new Map();
    this.onFlag = onFlag || (() => {});
    // Identifies this room's session in stored flags (room codes get reused).
    this.gameId = crypto.randomUUID();
    this.bank = bank;
    this.onChange = onChange || (() => {});
    this.timings = Object.fromEntries(
      Object.entries(BASE_TIMINGS).map(([k, v]) => [k, Math.round(v * timingScale)])
    );
    this.timingScale = timingScale;
    this.players = new Map(); // token -> player
    this.hostId = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.usedQuestions = new Set(); // every question this room has seen, across games
    this.usedGrids = new Set();
    this.gameQuestions = new Set(); // this game's, which never repeat
    this.gameGrids = new Set();
    this.timer = null;
    this.botTimers = [];
    this.lobbyRemovalTimers = new Map();
    this.removedTokens = new Set(); // players the host kicked; they can't rejoin this room
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.feedSeq = 0;
    this.resetGame();
  }

  // ───────────────────────────── helpers ─────────────────────────────

  resetGame() {
    this.clearTimers();
    this.phase = "lobby";
    this.phaseEndsAt = null;
    this.phaseDuration = null;
    this.question = null;
    this.reveal = null;
    this.summary = null;
    this.grid = null;
    this.pot = 0;
    this.champion = null;
    this.crownedChampion = null; // who won The Final (the crown can be stolen afterwards)
    this.prize = null;
    this.jackpotChoice = null;
    this.r1Index = 0;
    this.gridIndex = 0;
    this.finalIndex = 0;
    this.finalStartCount = 0;
    this.feed = [];
    this.earlyScheduled = false;
    this.paused = false;
    this.pausedRemaining = null;
    this.gameQuestions = new Set();
    this.gameGrids = new Set();
    for (const p of this.players.values()) {
      Object.assign(p, Room.freshPlayerState());
      p.status = "playing";
    }
  }

  static freshPlayerState() {
    return {
      score: 0,
      status: "playing", // playing | out | spectator
      outRound: null,
      frozen: false,
      freezeNext: false,
      answer: null,
      lives: 0, // set when The Final starts
      outAt: null, // Final question number you were knocked out on (for the standings)
      dunce: false, // picked the impossible answer on the jackpot question
      grid: null,
      stats: { correct: 0, wrong: 0, impossible: 0, gridFound: 0, busts: 0, fastestMs: null },
      predict: {
        points: 0,
        hits: 0,
        champion: null, // player id
        championValue: 0, // points it's worth, fixed when the pick is made
        championResult: null, // "won" | "lost"
        answer: null, // { choice, result, delta } for the current question
        gridCall: null, // player id for the current grid
        gridResult: null,
        jackpotCall: null, // "take" | "gamble"
        jackpotResult: null,
      },
    };
  }

  changed() {
    this.lastActivity = Date.now();
    this.onChange(this);
  }

  clearTimers() {
    clearTimeout(this.timer);
    this.timer = null;
    this.botTimers.forEach(clearTimeout);
    this.botTimers = [];
  }

  destroy() {
    this.clearTimers();
    this.lobbyRemovalTimers.forEach(clearTimeout);
    this.lobbyRemovalTimers.clear();
  }

  setPhase(phase, duration, onEnd) {
    this.clearTimers();
    this.phase = phase;
    this.earlyScheduled = false;
    this.paused = false;
    this.pausedRemaining = null;
    this.phaseDuration = duration || null;
    this.phaseEndsAt = duration ? Date.now() + duration : null;
    if (duration && onEnd) {
      this.phaseEnd = onEnd;
      this.timer = setTimeout(() => this.runPhaseEnd(), duration);
    } else {
      this.phaseEnd = null;
    }
    this.changed();
  }

  runPhaseEnd() {
    const fn = this.phaseEnd;
    this.phaseEnd = null;
    clearTimeout(this.timer);
    this.timer = null;
    if (fn) {
      try {
        fn.call(this);
      } catch (err) {
        console.error(`Room ${this.code}: error ending phase ${this.phase}`, err);
      }
    }
  }

  /** Everyone's done before the clock ran out: move on after a short beat. */
  endPhaseSoon() {
    if (this.earlyScheduled || !this.phaseEnd) return;
    this.earlyScheduled = true;
    if (this.paused) {
      // Everyone got their answer in while the clock was frozen: carry on.
      this.paused = false;
      this.pausedRemaining = null;
      this.addFeed("Everyone's locked in, so the clock is back on", "info");
    }
    clearTimeout(this.timer);
    this.botTimers.forEach(clearTimeout);
    this.botTimers = [];
    const delay = this.timings.earlyAdvance;
    this.phaseEndsAt = Date.now() + delay;
    this.timer = setTimeout(() => this.runPhaseEnd(), delay);
  }

  /** A phase length, stretched by the room's pace setting. */
  paced(key) {
    return Math.round(this.timings[key] * this.settings.pace);
  }

  answerWindow() {
    return Math.round(this.settings.answerTime * 1000 * this.timingScale * this.settings.pace);
  }

  // ───────────────────────────── pause ─────────────────────────────

  /**
   * Host-only: freezes the clock for everyone. Players (and bots) can still
   * answer while it's frozen; it just stops time running out on anyone.
   */
  pause(token) {
    if (!this.isHost(token)) return { error: "Only the host can pause." };
    if (this.paused) return { ok: true };
    if (!this.phaseEnd || !this.phaseEndsAt || this.earlyScheduled) return { error: "There's nothing to pause right now." };
    this.paused = true;
    this.pausedRemaining = Math.max(0, this.phaseEndsAt - Date.now());
    clearTimeout(this.timer);
    this.timer = null;
    this.phaseEndsAt = null;
    this.addFeed(`${this.players.get(token).name} froze the clock`, "info");
    this.changed();
    return { ok: true };
  }

  resume(token) {
    if (!this.isHost(token)) return { error: "Only the host can resume." };
    if (!this.paused) return { ok: true };
    this.paused = false;
    // Give everyone a few seconds to get their bearings if the clock was nearly out.
    const remaining = Math.max(this.pausedRemaining, Math.min(3000 * this.timingScale, this.phaseDuration || 0));
    this.pausedRemaining = null;
    this.phaseEndsAt = Date.now() + remaining;
    this.timer = setTimeout(() => this.runPhaseEnd(), remaining);
    this.addFeed(`${this.players.get(token).name} restarted the clock`, "info");
    this.changed();
    return { ok: true };
  }

  // ───────────────────────────── flagging questions ─────────────────────────────

  /** The question or grid on its reveal screen right now, if any. */
  flaggable() {
    if (REVEAL_PHASES.includes(this.phase) && this.question) {
      const q = this.question;
      return { id: q.id, kind: "question", text: q.text, answer: q.correct, impossible: [q.impossible] };
    }
    if (this.phase === "grid_reveal" && this.grid) {
      const g = this.grid;
      return {
        id: g.id,
        kind: "grid",
        // "Which chemical element…" + "…is liquid at room temperature?" reads as one question.
        text: `${g.lead.replace(/(\u2026|\.\.\.)\s*$/, "")} ${g.ask.replace(/^\s*(\u2026|\.\.\.)/, "")}`,
        answer: g.tiles.find((t) => t.correct)?.text,
        impossible: g.tiles.filter((t) => t.impossible).map((t) => t.text),
      };
    }
    return null;
  }

  /** A player flags the question on the reveal screen. One flag each; flagging again changes the reason. */
  flagQuestion(token, reason) {
    const p = this.players.get(token);
    if (!p || p.isBot) return { error: "You're not in this game." };
    if (!FLAG_REASONS[reason]) return { error: "Pick a reason." };
    const q = this.flaggable();
    if (!q) return { error: "You can flag a question while its answer is showing." };
    if (!this.flags.has(q.id)) this.flags.set(q.id, { ...q, by: new Map() });
    const entry = this.flags.get(q.id);
    entry.by.set(p.id, { name: p.name, reason });
    console.log("[flag]", JSON.stringify({ room: this.code, reason, by: p.name, kind: q.kind, id: q.id, text: q.text, answer: q.answer, impossible: q.impossible }));
    this.onFlag({ ...q, reason, gameId: this.gameId, room: this.code, playerId: p.id, playerName: p.name });
    this.changed();
    return { ok: true };
  }

  /** The session's flagged questions, most-flagged first. Host only. */
  flagReport() {
    return [...this.flags.values()]
      .map((f) => {
        const reasons = {};
        for (const { name, reason } of f.by.values()) (reasons[reason] = reasons[reason] || []).push(name);
        return {
          id: f.id,
          kind: f.kind,
          text: f.text,
          answer: f.answer,
          impossible: f.impossible,
          count: f.by.size,
          reasons: Object.entries(reasons).map(([reason, names]) => ({ reason, label: FLAG_REASONS[reason], names })),
        };
      })
      .sort((a, b) => b.count - a.count);
  }

  /** Phases where players are still answering, so skipping means "end it now". */
  static ANSWERING_PHASES = ["r1_question", "final_question", "jackpot_question", "grid_play", "grid_ask"];

  canSkip() {
    // The jackpot decision is the champion's to make, so the host can't skip it.
    return !!this.phaseEnd && this.phase !== "jackpot_decision";
  }

  /**
   * Host-only: end the current phase right away. On a waiting screen (intro,
   * reveal, standings) it moves straight on; while players are answering it
   * ends the question with the answers given so far.
   */
  skip(token) {
    if (!this.isHost(token)) return { error: "Only the host can skip ahead." };
    if (!this.canSkip()) return { error: "There's nothing to skip right now." };
    if (Room.ANSWERING_PHASES.includes(this.phase)) {
      this.addFeed(`${this.players.get(token).name} ended the question early`, "info");
    }
    this.runPhaseEnd();
    return { ok: true };
  }

  botTimeout(fn, ms) {
    this.botTimers.push(setTimeout(fn, ms));
  }

  addFeed(text, tone = "info") {
    this.feed.push({ id: ++this.feedSeq, text, tone });
    if (this.feed.length > 8) this.feed.shift();
  }

  get list() {
    return [...this.players.values()];
  }

  playing() {
    return this.list.filter((p) => p.status === "playing");
  }

  humans() {
    return this.list.filter((p) => !p.isBot);
  }

  connectedHumans() {
    return this.list.filter((p) => !p.isBot && p.connected);
  }

  byId(id) {
    return this.list.find((p) => p.id === id);
  }

  isHost(token) {
    const p = this.players.get(token);
    return !!p && p.id === this.hostId;
  }

  pickHost() {
    const current = this.byId(this.hostId);
    if (current && current.connected && !current.isBot) return;
    const next = this.connectedHumans()[0] || this.humans()[0];
    this.hostId = next ? next.id : null;
  }

  nextAvatar() {
    const used = new Set(this.list.map((p) => p.avatar));
    return AVATARS.find((a) => !used.has(a)) || AVATARS[this.players.size % AVATARS.length];
  }

  uniqueName(name) {
    const taken = new Set(this.list.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 100; i++) {
      const candidate = `${name.slice(0, 13)} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return name;
  }

  rank(players) {
    return [...players].sort(
      (a, b) =>
        b.score - a.score ||
        b.stats.correct - a.stats.correct ||
        (a.stats.fastestMs ?? Infinity) - (b.stats.fastestMs ?? Infinity) ||
        a.joinedAt - b.joinedAt
    );
  }

  // ───────────────────────────── players ─────────────────────────────

  join({ token, name, socketId }) {
    if (this.removedTokens.has(token)) return { error: "The host removed you from this game." };
    const existing = this.players.get(token);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      const cleaned = cleanName(name);
      if (this.phase === "lobby" && cleaned && cleaned !== existing.name) {
        existing.name = this.uniqueName(cleaned);
      }
      clearTimeout(this.lobbyRemovalTimers.get(token));
      this.lobbyRemovalTimers.delete(token);
      this.pickHost();
      this.changed();
      return { player: existing };
    }

    const clean = cleanName(name);
    if (!clean) return { error: "Please enter a name." };
    if (this.players.size >= MAX_PLAYERS) return { error: "This game is full." };

    const player = {
      id: crypto.randomBytes(6).toString("hex"),
      token,
      name: this.uniqueName(clean),
      avatar: this.nextAvatar(),
      isBot: false,
      connected: true,
      socketId,
      joinedAt: Date.now() + Math.random(),
      ...Room.freshPlayerState(),
    };
    if (this.phase !== "lobby") {
      player.status = "spectator";
      this.addFeed(`${player.name} is watching from the audience`, "info");
    }
    this.players.set(token, player);
    if (!this.hostId) this.hostId = player.id;
    this.pickHost();
    this.changed();
    return { player };
  }

  disconnect(token) {
    const p = this.players.get(token);
    if (!p) return;
    p.connected = false;
    p.socketId = null;
    if (this.phase === "lobby") {
      clearTimeout(this.lobbyRemovalTimers.get(token));
      this.lobbyRemovalTimers.set(
        token,
        setTimeout(() => {
          this.lobbyRemovalTimers.delete(token);
          const still = this.players.get(token);
          if (still && !still.connected && this.phase === "lobby") this.removePlayer(token);
        }, this.timings.lobbyDisconnectGrace)
      );
    }
    this.pickHost();
    this.changed();
  }

  removePlayer(token, { quiet = false } = {}) {
    const p = this.players.get(token);
    if (!p) return;
    this.players.delete(token);
    if (!quiet && this.phase !== "lobby" && p.status === "playing") {
      this.addFeed(`${p.name} left the game`, "bad");
    }
    this.pickHost();
    this.checkAllDone();
    this.crownIfLastStanding();
    this.changed();
  }

  /** If someone leaving the Final leaves one player standing, that player wins. */
  crownIfLastStanding() {
    if (this.phase.startsWith("final") && this.playing().length === 1 && this.phaseEnd) {
      const last = this.playing()[0];
      this.phaseEnd = () => this.crownChampion(last);
      this.endPhaseSoon();
    }
  }

  leave(token) {
    const p = this.players.get(token);
    if (!p) return;
    if (this.phase === "lobby" || p.status === "spectator") {
      this.removePlayer(token);
    } else {
      // Keep their score on the board, but they no longer take part.
      p.connected = false;
      p.socketId = null;
      if (p.status === "playing") {
        p.status = "out";
        p.outRound = this.currentRoundNumber();
        this.addFeed(`${p.name} walked away from the game`, "bad");
      }
      this.pickHost();
      this.checkAllDone();
      this.crownIfLastStanding();
      this.changed();
    }
  }

  currentRoundNumber() {
    if (this.phase.startsWith("r1")) return 1;
    if (this.phase.startsWith("grid")) return 2;
    return 3;
  }

  // ───────────────────────────── host controls ─────────────────────────────

  updateSettings(token, patch = {}) {
    if (!this.isHost(token)) return { error: "Only the host can change settings." };
    if (patch.pace !== undefined) {
      const pace = Number(patch.pace);
      if (!PACES.includes(pace)) return { error: "Unknown pace." };
      // Applies from the next screen onwards, so it's safe mid-game.
      if (pace !== this.settings.pace && this.phase !== "lobby") {
        this.addFeed(`Pace changed to ${PACE_NAMES[PACES.indexOf(pace)]}`, "info");
      }
      this.settings.pace = pace;
    }
    if (this.phase !== "lobby") {
      this.changed();
      return { ok: true };
    }
    if (patch.topics !== undefined) {
      if (patch.topics === null) this.settings.topics = null;
      else {
        if (!Array.isArray(patch.topics)) return { error: "Pick some categories." };
        const topics = [...new Set(patch.topics)].filter((t) => ALL_TOPICS.includes(t));
        if (!topics.length) return { error: "Pick at least one category." };
        // Every topic chosen means no filter at all.
        this.settings.topics = topics.length === ALL_TOPICS.length ? null : ALL_TOPICS.filter((t) => topics.includes(t));
      }
    }
    for (const [key, [min, max]] of Object.entries(SETTING_LIMITS)) {
      if (patch[key] !== undefined) {
        const n = Math.round(Number(patch[key]));
        if (Number.isFinite(n)) this.settings[key] = Math.min(max, Math.max(min, n));
      }
    }
    this.changed();
    return { ok: true };
  }

  addBot(token) {
    if (!this.isHost(token) || this.phase !== "lobby") return { error: "Only the host can add bots." };
    if (this.players.size >= MAX_PLAYERS) return { error: "This game is full." };
    const taken = new Set(this.list.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !taken.has(n)) || this.uniqueName("Bot");
    const botToken = `bot-${crypto.randomBytes(6).toString("hex")}`;
    this.players.set(botToken, {
      id: crypto.randomBytes(6).toString("hex"),
      token: botToken,
      name,
      avatar: "🤖",
      isBot: true,
      skill: rand(0.55, 0.85),
      connected: true,
      socketId: null,
      joinedAt: Date.now() + Math.random(),
      ...Room.freshPlayerState(),
    });
    this.changed();
    return { ok: true };
  }

  /** Host-only: remove a player, in the lobby or mid-game. They can't rejoin this room. */
  kick(token, targetId) {
    if (!this.isHost(token)) return { error: "Only the host can remove players." };
    const target = this.byId(targetId);
    if (!target || target.id === this.hostId) return { error: "Can't remove that player." };
    if (target.id === this.champion) return { error: "You can't remove the champion." };
    const socketId = target.socketId;
    this.removedTokens.add(target.token);
    if (this.phase !== "lobby") this.addFeed(`${target.name} was removed by the host`, "bad");
    this.removePlayer(target.token, { quiet: true });
    return { ok: true, kickedSocketId: socketId };
  }

  start(token) {
    if (!this.isHost(token)) return { error: "Only the host can start the game." };
    if (this.phase !== "lobby") return { error: "The game has already started." };
    const contestants = this.list.filter((p) => p.status !== "spectator");
    if (contestants.length < 2) return { error: "You need at least 2 contestants. Add a bot to play solo!" };
    const check = this.categoryCheck();
    if (!check.ok) return { error: check.reason };
    this.resetGame();
    this.addFeed("Welcome to Impossible! Avoid the impossible answers…", "info");
    this.setPhase("r1_intro", this.paced("intro"), this.nextQualifier);
    return { ok: true };
  }

  /**
   * Whether the host's topics have enough for a game with these settings.
   * Counts every question in the topics (ones seen in earlier games can come
   * back), against Round 1's questions plus about 11 more, and the grids.
   */
  categoryCheck() {
    const needQuestions = this.settings.qualifierQuestions + QUESTIONS_AFTER_ROUND_1;
    const needGrids = this.settings.gridRounds;
    const counts = this.bank.topicCounts();
    const topics = this.settings.topics || ALL_TOPICS;
    const questions = topics.reduce((n, t) => n + (counts[t]?.questions || 0), 0);
    const grids = topics.reduce((n, t) => n + (counts[t]?.grids || 0), 0);
    let reason = null;
    if (questions < needQuestions) {
      reason = `Your categories have ${questions} questions, and this game needs about ${needQuestions}. Add a category, or choose fewer Qualifier questions.`;
    } else if (grids < needGrids) {
      reason = `Your categories have ${grids} grid${grids === 1 ? "" : "s"}, and this game has ${needGrids}. Add a category, or choose fewer grids.`;
    }
    return { ok: !reason, reason, questions, grids, needQuestions, needGrids };
  }

  playAgain(token) {
    if (!this.isHost(token)) return { error: "Only the host can restart." };
    if (this.phase !== "game_over") return { error: "The game is still running." };
    for (const p of this.list) if (!p.connected && !p.isBot) this.players.delete(p.token);
    this.resetGame();
    this.pickHost();
    this.changed();
    return { ok: true };
  }

  // ───────────────────────────── multiple-choice questions ─────────────────────────────

  /** Draws the next question from the host's topics, never one already asked this game. */
  draw(kind = {}) {
    return this.bank.drawQualifier(this.usedQuestions, { ...kind, topics: this.settings.topics, avoid: this.gameQuestions });
  }

  presentQuestion(q) {
    this.question = {
      id: q.id,
      text: q.text,
      options: shuffle([q.correct, ...q.wrong, q.impossible]),
      correct: q.correct,
      impossible: q.impossible,
      why: q.why,
      hard: q.hard,
    };
    this.questionStartedAt = Date.now();
    this.reveal = null;
    for (const p of this.list) {
      p.answer = null;
      p.predict.answer = null;
    }
  }

  eligibleToAnswer(p) {
    if (this.phase === "jackpot_question") return this.eligibleForJackpot(p);
    if (!p || p.status !== "playing") return false;
    if (this.phase === "r1_question") return !p.frozen;
    if (this.phase === "final_question") return true;
    return false;
  }

  /** On the jackpot question, the champion plays for the money and everyone else (not spectators) for the crown. */
  eligibleForJackpot(p) {
    return !!p && this.phase === "jackpot_question" && (p.id === this.champion || p.status === "out");
  }

  answer(token, choice) {
    const p = this.players.get(token);
    if (!QUESTION_PHASES.includes(this.phase) || this.earlyScheduled) return { error: "Too late!" };
    if (!this.eligibleToAnswer(p)) return { error: "You can't answer this one." };
    if (p.answer) return { error: "You've already locked in." };
    if (!this.question.options.includes(choice)) return { error: "Invalid answer." };
    p.answer = { choice, ms: Date.now() - this.questionStartedAt };
    this.checkAllDone();
    this.changed();
    return { ok: true };
  }

  checkAllDone() {
    if (QUESTION_PHASES.includes(this.phase)) {
      const eligible = this.list.filter((p) => this.eligibleToAnswer(p));
      if (eligible.length === 0 || eligible.every((p) => p.answer)) this.endPhaseSoon();
    } else if (this.phase === "grid_play") {
      const inGrid = this.playing();
      if (inGrid.length === 0 || inGrid.every((p) => p.grid && p.grid.status !== "playing")) this.endPhaseSoon();
    } else if (this.phase === "grid_ask") {
      const inGrid = this.playing().filter((p) => p.grid);
      if (inGrid.length === 0 || inGrid.every((p) => p.grid.answer !== null)) this.endPhaseSoon();
    }
  }

  classify(choice) {
    if (!choice) return "timeout";
    if (choice === this.question.correct) return "correct";
    if (choice === this.question.impossible) return "impossible";
    return "wrong";
  }

  scheduleBotAnswers(windowMs, { hard = false } = {}) {
    const bots = this.list.filter((p) => p.isBot && this.eligibleToAnswer(p));
    for (const bot of bots) {
      const delay = rand(this.timings.botMinDelay, Math.max(this.timings.botMinDelay + 1, windowMs * 0.75));
      this.botTimeout(() => {
        if (!this.question || bot.answer) return;
        const skill = hard ? bot.skill - 0.2 : bot.skill;
        const roll = Math.random();
        let choice;
        if (roll < skill) choice = this.question.correct;
        else if (roll < skill + (1 - skill) * 0.4) choice = this.question.impossible;
        else {
          const wrongs = this.question.options.filter(
            (o) => o !== this.question.correct && o !== this.question.impossible
          );
          choice = wrongs[Math.floor(Math.random() * wrongs.length)];
        }
        this.answer(bot.token, choice);
      }, delay);
    }
    // Knocked-out bots play along from the audience.
    for (const bot of this.list.filter((p) => p.isBot && this.isAudience(p))) {
      this.botTimeout(() => {
        if (!this.question || bot.predict.answer) return;
        const opts = this.question.options;
        const choice = Math.random() < bot.skill ? this.question.correct : opts[Math.floor(Math.random() * opts.length)];
        this.audienceAnswer(bot.token, choice);
      }, rand(this.timings.botMinDelay, Math.max(this.timings.botMinDelay + 1, windowMs * 0.75)));
    }
  }

  // ───────────────────────────── Audience predictions ─────────────────────────────

  isAudience(p) {
    if (!p || this.phase === "lobby" || this.phase === "game_over") return false;
    if (p.status === "out") return !this.eligibleForJackpot(p); // stealing is the real game, not a prediction
    return p.status === "spectator";
  }

  awardPrediction(p, points) {
    p.predict.points += points;
    if (points > 0) p.predict.hits++;
  }

  canPickChampion(p) {
    return this.isAudience(p) && !this.champion && this.playing().length > 1;
  }

  /** A champion pick is worth more the more rivals are still in the game. */
  championPickValue() {
    return AUDIENCE.championPerRival * Math.max(1, this.playing().length - 1);
  }

  /** Back a contestant to win the whole game. Can be changed until The Final starts. */
  predictChampion(token, playerId) {
    const p = this.players.get(token);
    if (!this.canPickChampion(p)) return { error: "Champion picks are closed." };
    const target = this.byId(playerId);
    if (!target || target.status !== "playing") return { error: "Pick someone who's still in the game." };
    if (p.predict.champion !== target.id) {
      p.predict.champion = target.id;
      p.predict.championValue = this.championPickValue();
    }
    this.changed();
    return { ok: true };
  }

  /** Answer the current question from the audience, for audience points only. */
  audienceAnswer(token, choice) {
    const p = this.players.get(token);
    // Open right up to the reveal, even after the contestants have all answered.
    if (!QUESTION_PHASES.includes(this.phase)) return { error: "Too late!" };
    if (!this.isAudience(p)) return { error: "Only the audience can play along." };
    if (p.predict.answer) return { error: "You've already locked in." };
    if (!this.question.options.includes(choice)) return { error: "Invalid answer." };
    p.predict.answer = { choice, result: null, delta: 0 };
    this.changed();
    return { ok: true };
  }

  /** Call who will find the most impossible tiles in the current grid. */
  predictGrid(token, playerId) {
    const p = this.players.get(token);
    if (this.phase !== "grid_play" || this.earlyScheduled || !this.isAudience(p)) return { error: "Grid calls are closed." };
    const target = this.byId(playerId);
    if (!target || target.status !== "playing" || !target.grid) return { error: "Pick someone who's playing this grid." };
    p.predict.gridCall = target.id;
    this.changed();
    return { ok: true };
  }

  /** Call whether the champion takes the money or gambles. */
  predictJackpot(token, gamble) {
    const p = this.players.get(token);
    if (this.phase !== "jackpot_decision" || !this.isAudience(p)) return { error: "Jackpot calls are closed." };
    if (p.predict.jackpotCall) return { error: "You've already made your call." };
    p.predict.jackpotCall = gamble ? "gamble" : "take";
    this.changed();
    return { ok: true };
  }

  /** Scores everyone who played along with the current question. */
  scoreAudienceAnswers() {
    const results = {};
    for (const p of this.list) {
      if (!p.predict.answer) continue;
      const result = this.classify(p.predict.answer.choice);
      const delta = result === "correct" ? AUDIENCE.playAlong : result === "impossible" ? AUDIENCE.playAlongImpossible : 0;
      this.awardPrediction(p, delta);
      Object.assign(p.predict.answer, { result, delta });
      results[p.id] = { choice: p.predict.answer.choice, result, delta };
    }
    return results;
  }

  /** Bots in the audience back whoever looks strongest (usually). */
  botsPickChampion() {
    const contenders = this.rank(this.playing());
    if (contenders.length < 2) return;
    for (const bot of this.list.filter((p) => p.isBot && this.isAudience(p) && !p.predict.champion)) {
      const pick = Math.random() < 0.6 ? contenders[0] : contenders[Math.floor(Math.random() * contenders.length)];
      bot.predict.champion = pick.id;
      bot.predict.championValue = this.championPickValue();
    }
  }

  // ───────────────────────────── Round 1: Qualifier ─────────────────────────────

  /** The Qualifier gets harder as it goes: the last 40% of its questions are hard ones. */
  static qualifierIsHard(index, total) {
    return index > total - Math.round(total * 0.4);
  }

  nextQualifier() {
    if (this.r1Index >= this.settings.qualifierQuestions) return this.qualifierSummary();
    this.r1Index++;
    const hard = Room.qualifierIsHard(this.r1Index, this.settings.qualifierQuestions);
    this.presentQuestion(this.draw(hard ? { hard: true } : { notHard: true }));
    for (const p of this.list) {
      p.frozen = p.status === "playing" && p.freezeNext;
      p.freezeNext = false;
    }
    const windowMs = this.answerWindow();
    this.setPhase("r1_question", windowMs, this.revealQualifier);
    this.scheduleBotAnswers(windowMs);
    this.checkAllDone();
  }

  revealQualifier() {
    const windowMs = this.answerWindow();
    const eligible = this.list.filter((p) => p.status === "playing" && !p.frozen);
    const allImpossible =
      eligible.length > 1 && eligible.every((p) => this.classify(p.answer?.choice) === "impossible");
    const results = {};

    for (const p of this.list.filter((x) => x.status === "playing")) {
      if (p.frozen) {
        results[p.id] = { result: "frozen", delta: 0 };
        continue;
      }
      const result = this.classify(p.answer?.choice);
      let delta = 0;
      if (result === "correct") {
        const speed = Math.max(0, 1 - p.answer.ms / windowMs);
        delta = 100 + Math.round(50 * speed);
        p.stats.correct++;
        p.stats.fastestMs = Math.min(p.stats.fastestMs ?? Infinity, p.answer.ms);
      } else if (result === "impossible") {
        delta = -100;
        p.stats.impossible++;
        if (!allImpossible) {
          p.freezeNext = true;
          this.addFeed(`${p.name} picked the IMPOSSIBLE answer and is frozen out!`, "bad");
        }
      } else if (result === "wrong") {
        p.stats.wrong++;
      }
      p.score += delta;
      results[p.id] = { choice: p.answer?.choice || null, result, delta };
    }
    if (allImpossible) this.addFeed("Everyone went impossible! Nobody is frozen this time.", "bad");

    this.reveal = {
      correct: this.question.correct,
      impossible: this.question.impossible,
      why: this.question.why,
      results,
      audience: this.scoreAudienceAnswers(),
      spared: allImpossible,
    };
    this.setPhase("r1_reveal", this.paced("reveal"), this.nextQualifier);
  }

  /** Everyone carries on to The Grid; the summary is just the standings so far. */
  qualifierSummary() {
    const ranked = this.rank(this.playing());
    for (const p of this.list) {
      p.frozen = false;
      p.freezeNext = false;
    }
    this.question = null;
    this.reveal = null;
    this.summary = {
      title: "Qualifier complete",
      ranking: ranked.map((p) => p.id),
      lives: this.livesFor(ranked),
      next: "The Grid",
    };
    this.addFeed("Nobody goes home yet! Your score decides your lives in The Final.", "info");
    this.setPhase("r1_summary", this.paced("summary"), this.startGrid);
  }

  // ───────────────────────────── Round 2: The Grid ─────────────────────────────

  startGrid() {
    this.summary = null;
    this.setPhase("grid_intro", this.paced("intro"), this.nextGrid);
  }

  nextGrid() {
    if (this.gridIndex >= this.settings.gridRounds) return this.gridSummary();
    this.gridIndex++;
    const g = this.bank.drawGrid(this.usedGrids, { topics: this.settings.topics, avoid: this.gameGrids });
    const tiles = shuffle(g.tiles);
    this.grid = {
      id: g.id,
      lead: g.lead,
      ask: g.ask,
      tiles,
      impossibleCount: tiles.filter((t) => t.impossible).length,
    };
    this.reveal = null;
    for (const p of this.playing()) p.grid = { picks: [], status: "playing", found: 0, answer: null };
    for (const p of this.list) {
      p.predict.gridCall = null;
      p.predict.gridResult = null;
    }
    this.setPhase("grid_play", this.paced("gridPlay"), this.askGrid);
    this.scheduleBotGrid();
    const inGrid = this.playing();
    for (const bot of this.list.filter((p) => p.isBot && this.isAudience(p))) {
      bot.predict.gridCall = inGrid[Math.floor(Math.random() * inGrid.length)]?.id || null;
    }
  }

  gridPick(token, index) {
    const p = this.players.get(token);
    if (this.phase !== "grid_play" || this.earlyScheduled) return { error: "Too late!" };
    if (!p || p.status !== "playing" || !p.grid || p.grid.status !== "playing") return { error: "You can't pick right now." };
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= this.grid.tiles.length) return { error: "Invalid tile." };
    if (p.grid.picks.includes(i)) return { error: "Already picked." };
    p.grid.picks.push(i);
    if (this.grid.tiles[i].impossible) {
      p.grid.found++;
      if (p.grid.found === this.grid.impossibleCount) {
        p.grid.status = "perfect";
        this.addFeed(`${p.name} cleared the whole grid!`, "good");
      }
    } else {
      p.grid.status = "bust";
      this.addFeed(`${p.name} picked a POSSIBLE answer and busted!`, "bad");
    }
    this.checkAllDone();
    this.changed();
    return { ok: true, impossible: this.grid.tiles[i].impossible };
  }

  gridBank(token) {
    const p = this.players.get(token);
    if (this.phase !== "grid_play" || !p || !p.grid || p.grid.status !== "playing") return { error: "Nothing to bank." };
    p.grid.status = "banked";
    if (p.grid.found) this.addFeed(`${p.name} banked £${p.grid.found * GRID_TILE_PRIZE}`, "good");
    this.checkAllDone();
    this.changed();
    return { ok: true };
  }

  scheduleBotGrid() {
    const step = (bot) => {
      this.botTimeout(() => {
        if (this.phase !== "grid_play" || !bot.grid || bot.grid.status !== "playing") return;
        const found = bot.grid.found;
        // Push your luck... or not.
        if (found >= 2 && Math.random() < 0.18 * found - 0.15) {
          this.gridBank(bot.token);
          return;
        }
        const remaining = this.grid.tiles.map((t, i) => ({ t, i })).filter(({ i }) => !bot.grid.picks.includes(i));
        const imp = remaining.filter(({ t }) => t.impossible);
        const pos = remaining.filter(({ t }) => !t.impossible);
        const useImp = imp.length && (Math.random() < bot.skill + 0.12 || !pos.length);
        const pool = useImp ? imp : pos;
        const choice = pool[Math.floor(Math.random() * pool.length)];
        if (choice) this.gridPick(bot.token, choice.i);
        if (bot.grid.status === "playing") step(bot);
      }, rand(this.timings.botMinDelay, this.timings.botMinDelay * 2.5));
    };
    this.list.filter((p) => p.isBot && p.status === "playing").forEach(step);
  }

  /** Part two: reveal the rest of the question; everyone picks the one correct tile. */
  askGrid() {
    for (const p of this.playing()) {
      if (p.grid && p.grid.status === "playing") p.grid.status = "banked"; // time up = auto bank
    }
    this.addFeed("Here's the rest of the question…", "info");
    this.setPhase("grid_ask", this.paced("gridAsk"), this.revealGrid);
    this.scheduleBotGridAnswers();
    this.checkAllDone();
  }

  gridAnswer(token, index) {
    const p = this.players.get(token);
    if (this.phase !== "grid_ask" || this.earlyScheduled) return { error: "Too late!" };
    if (!p || p.status !== "playing" || !p.grid) return { error: "You can't answer right now." };
    if (p.grid.answer !== null) return { error: "You've already locked in." };
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= this.grid.tiles.length) return { error: "Invalid tile." };
    if (p.grid.picks.includes(i) && this.grid.tiles[i].impossible) return { error: "You already know that one's impossible." };
    p.grid.answer = i;
    this.checkAllDone();
    this.changed();
    return { ok: true };
  }

  scheduleBotGridAnswers() {
    const bots = this.list.filter((p) => p.isBot && p.status === "playing" && p.grid);
    const windowMs = this.paced("gridAsk");
    for (const bot of bots) {
      this.botTimeout(() => {
        if (this.phase !== "grid_ask" || bot.grid.answer !== null) return;
        const options = this.grid.tiles
          .map((t, i) => ({ t, i }))
          .filter(({ t, i }) => !(t.impossible && bot.grid.picks.includes(i)));
        const right = options.find(({ t }) => t.correct);
        const pick = Math.random() < bot.skill - 0.1 ? right : options[Math.floor(Math.random() * options.length)];
        this.gridAnswer(bot.token, pick.i);
      }, rand(this.timings.botMinDelay, Math.max(this.timings.botMinDelay + 1, windowMs * 0.6)));
    }
  }

  revealGrid() {
    const results = {};
    let potGain = 0;
    for (const p of this.playing()) {
      if (!p.grid) continue;
      let delta = 0;
      if (p.grid.status === "bust") {
        p.stats.busts++;
      } else {
        delta = p.grid.found * GRID_TILE_POINTS + (p.grid.status === "perfect" ? PERFECT_GRID_BONUS : 0);
        potGain += p.grid.found * GRID_TILE_PRIZE;
        p.stats.gridFound += p.grid.found;
      }
      // Part two: the correct answer earns a bonus even if you busted in part one.
      const answeredCorrectly = p.grid.answer !== null && !!this.grid.tiles[p.grid.answer].correct;
      if (answeredCorrectly) {
        delta += GRID_ANSWER_POINTS;
        potGain += GRID_ANSWER_PRIZE;
        p.stats.correct++;
      }
      p.score += delta;
      results[p.id] = {
        status: p.grid.status,
        found: p.grid.found,
        picks: p.grid.picks,
        answer: p.grid.answer,
        answeredCorrectly,
        delta,
      };
    }
    this.pot += potGain;
    if (potGain) this.addFeed(`£${potGain.toLocaleString("en-GB")} added to the prize pot!`, "good");
    const correctTile = this.grid.tiles.find((t) => t.correct);
    // Audience: who found the most impossible tiles (ties all count)?
    const inGrid = this.playing().filter((p) => p.grid);
    const most = Math.max(0, ...inGrid.map((p) => p.grid.found));
    const topFinders = most > 0 ? inGrid.filter((p) => p.grid.found === most).map((p) => p.id) : [];
    for (const p of this.list) {
      if (!p.predict.gridCall) continue;
      const hit = topFinders.includes(p.predict.gridCall);
      p.predict.gridResult = hit ? "won" : "lost";
      if (hit) this.awardPrediction(p, AUDIENCE.gridCall);
    }
    this.reveal = { grid: results, potGain, correct: correctTile ? correctTile.text : null, topFinders };
    this.setPhase("grid_reveal", this.paced("gridReveal"), this.nextGrid);
  }

  gridSummary() {
    this.grid = null;
    this.reveal = null;
    const ranked = this.rank(this.playing());
    this.summary = {
      title: "The Grid is complete",
      ranking: ranked.map((p) => p.id),
      lives: this.livesFor(ranked),
      next: "The Final",
    };
    this.setPhase("grid_summary", this.paced("summary"), this.startFinal);
  }

  // ───────────────────────────── Round 3: The Final ─────────────────────────────

  /**
   * Lives for The Final, by the standings: top third 3, middle third 2,
   * bottom third 1. With 2 players that's 3 and 2.
   */
  livesFor(ranked) {
    const n = ranked.length;
    const top = Math.ceil(n / 3);
    const middle = Math.ceil((n - top) / 2);
    const lives = {};
    ranked.forEach((p, i) => {
      lives[p.id] = i < top ? MAX_LIVES : i < top + middle ? MAX_LIVES - 1 : MAX_LIVES - 2;
    });
    return lives;
  }

  startFinal() {
    const ranked = this.rank(this.playing());
    const lives = this.livesFor(ranked);
    for (const p of ranked) {
      p.lives = lives[p.id];
      p.outAt = null;
    }
    this.finalStartCount = ranked.length;
    this.summary = null;
    this.finalIndex = 0;
    this.setPhase("final_intro", this.paced("intro"), this.nextFinalQuestion);
  }

  nextFinalQuestion() {
    this.finalIndex++;
    // Questions get harder as the field thins out (or the Final drags on).
    const left = this.playing().length;
    const hard = this.finalIndex > 6 || left <= Math.max(2, Math.ceil(this.finalStartCount / 3));
    this.presentQuestion(this.draw({ hard }));
    this.setPhase("final_question", this.paced("finalAnswer"), this.revealFinal);
    this.scheduleBotAnswers(this.paced("finalAnswer"));
    this.checkAllDone();
  }

  revealFinal() {
    const alive = this.playing();
    const results = {};
    const outcome = new Map(); // player -> lives they would lose (Infinity = knocked out)

    for (const p of alive) {
      const result = this.classify(p.answer?.choice);
      if (result === "correct") outcome.set(p, 0);
      else if (result === "impossible") outcome.set(p, Infinity);
      else outcome.set(p, 1); // wrong answer or no answer
    }

    // If this question would knock out everyone still standing, nobody goes.
    const wouldGo = alive.filter((p) => outcome.get(p) >= p.lives);
    const spared = alive.length > 1 && wouldGo.length === alive.length;

    const knockedOut = [];
    for (const p of alive) {
      const result = this.classify(p.answer?.choice);
      let delta = 0;
      let livesLost = 0;
      if (result === "correct") {
        delta = FINAL_CORRECT_POINTS;
        p.stats.correct++;
        p.stats.fastestMs = Math.min(p.stats.fastestMs ?? Infinity, p.answer.ms);
      } else if (result === "impossible") {
        p.stats.impossible++;
      } else if (result === "wrong") {
        p.stats.wrong++;
      }
      if (!spared && outcome.get(p) > 0) {
        livesLost = Math.min(p.lives, outcome.get(p));
        p.lives -= livesLost;
        if (p.lives <= 0) knockedOut.push(p);
      }
      p.score += delta;
      results[p.id] = { choice: p.answer?.choice || null, result, delta, livesLost, lives: p.lives, out: p.lives <= 0 };
    }

    for (const p of knockedOut) {
      p.status = "out";
      p.outRound = 3;
      p.outAt = this.finalIndex;
      const why = this.classify(p.answer?.choice) === "impossible" ? "picked the IMPOSSIBLE answer" : "ran out of lives";
      this.addFeed(`${p.name} ${why} and is out!`, "bad");
    }
    if (spared) this.addFeed("That would have knocked out everyone left, so nobody goes!", "bad");
    else if (knockedOut.length && this.playing().length > 1) this.addFeed(`${this.playing().length} players left standing`, "info");
    this.botsPickChampion();

    const remaining = this.playing();
    let champion = null;
    if (remaining.length === 1) champion = remaining[0];
    else if (this.finalIndex >= FINAL_MAX_QUESTIONS) {
      champion = this.rank(remaining)[0];
      this.addFeed(`Time's up! ${champion.name} has the highest score still standing.`, "info");
    }

    this.reveal = {
      correct: this.question.correct,
      impossible: this.question.impossible,
      why: this.question.why,
      results,
      audience: this.scoreAudienceAnswers(),
      spared,
      eliminated: knockedOut.map((p) => p.id),
      champion: champion ? champion.id : null,
    };
    this.setPhase(
      "final_reveal",
      this.paced("finalReveal"),
      champion ? () => this.crownChampion(champion) : this.nextFinalQuestion
    );
  }

  crownChampion(champion) {
    this.champion = champion.id;
    this.crownedChampion = champion.id;
    for (const p of this.playing()) {
      if (p.id !== champion.id) {
        p.status = "out";
        p.outRound = 3;
      }
    }
    this.question = null;
    this.reveal = null;
    this.addFeed(`${champion.name} is the champion!`, "good");
    const backers = this.list.filter((p) => p.predict.champion);
    for (const p of backers) {
      const hit = p.predict.champion === champion.id;
      p.predict.championResult = hit ? "won" : "lost";
      if (hit) this.awardPrediction(p, p.predict.championValue);
    }
    const right = backers.filter((p) => p.predict.championResult === "won").length;
    if (backers.length) this.addFeed(`${right} of ${backers.length} in the audience backed ${champion.name}`, "info");
    for (const p of this.list) {
      p.predict.jackpotCall = null;
      p.predict.jackpotResult = null;
    }
    this.setPhase("jackpot_decision", this.paced("jackpotDecision"), () => this.jackpotDecision(champion.token, false, true));
    this.scheduleBotJackpotDecision();
  }

  scheduleBotJackpotDecision() {
    for (const bot of this.list.filter((p) => p.isBot && this.isAudience(p))) {
      bot.predict.jackpotCall = Math.random() < 0.5 ? "gamble" : "take";
    }
    const champion = this.byId(this.champion);
    if (!champion || !champion.isBot) return;
    this.botTimeout(() => {
      // The crown is at stake now: bots gamble more when the pot is small.
      const gamble = Math.random() < (this.pot < 1000 ? 0.75 : 0.35);
      this.jackpotDecision(champion.token, gamble);
    }, rand(2500, 5000) * this.timingScale);
  }

  // ───────────────────────────── Jackpot ─────────────────────────────

  jackpotDecision(token, gamble, timedOut = false) {
    const p = this.players.get(token);
    if (this.phase !== "jackpot_decision" || !p || p.id !== this.champion) return { error: "Not your decision!" };
    this.jackpotChoice = gamble ? "gamble" : "take";
    const callers = this.list.filter((x) => x.predict.jackpotCall);
    for (const x of callers) {
      const hit = x.predict.jackpotCall === this.jackpotChoice;
      x.predict.jackpotResult = hit ? "won" : "lost";
      if (hit) this.awardPrediction(x, AUDIENCE.jackpotCall);
    }
    if (!gamble) {
      this.prize = this.pot;
      this.addFeed(
        timedOut ? `${p.name} ran out of time and keeps £${this.pot.toLocaleString("en-GB")}` : `${p.name} takes the money: £${this.pot.toLocaleString("en-GB")}`,
        "good"
      );
      this.gameOver();
      return { ok: true };
    }
    this.addFeed(`${p.name} gambles for £${this.settings.jackpot.toLocaleString("en-GB")}, with the crown on the line!`, "info");
    this.addFeed("Everyone else: answer right and fast to steal the crown!", "info");
    this.presentQuestion(this.draw({ hard: true }));
    this.setPhase("jackpot_question", this.paced("jackpotAnswer"), this.revealJackpot);
    this.scheduleBotAnswers(this.paced("jackpotAnswer"), { hard: true });
    return { ok: true };
  }

  revealJackpot() {
    const champ = this.byId(this.champion);
    const results = {};
    const answerers = this.list.filter((p) => p.id === this.champion || p.status === "out");
    for (const p of answerers) {
      const result = this.classify(p.answer?.choice);
      if (result === "impossible") {
        p.dunce = true;
        p.stats.impossible++;
      } else if (result === "wrong") p.stats.wrong++;
      else if (result === "correct") p.stats.correct++;
      results[p.id] = { choice: p.answer?.choice || null, result, delta: 0, ms: p.answer?.ms ?? null };
    }
    const champResult = champ ? results[champ.id]?.result || "timeout" : "timeout";
    const jackpotWon = champResult === "correct";
    this.prize = jackpotWon ? this.settings.jackpot : 0;

    // Champion got it wrong: the fastest correct answer in the room steals the crown.
    let stolenBy = null;
    if (!jackpotWon) {
      const thieves = answerers
        .filter((p) => p.id !== this.champion && results[p.id].result === "correct")
        .sort((a, b) => a.answer.ms - b.answer.ms);
      stolenBy = thieves[0] || null;
    }
    const dunces = answerers.filter((p) => results[p.id].result === "impossible");

    this.reveal = {
      correct: this.question.correct,
      impossible: this.question.impossible,
      why: this.question.why,
      results,
      audience: this.scoreAudienceAnswers(),
      jackpotWon,
      stolenBy: stolenBy ? stolenBy.id : null,
      previousChampion: champ ? champ.id : null,
    };

    if (jackpotWon) {
      this.addFeed(`${champ.name} WINS THE JACKPOT! £${this.settings.jackpot.toLocaleString("en-GB")}!`, "good");
    } else if (stolenBy) {
      this.addFeed(`${champ?.name || "The champion"} got it wrong, and ${stolenBy.name} STEALS THE CROWN!`, "bad");
      this.champion = stolenBy.id;
    } else {
      this.addFeed(`${champ?.name || "The champion"} lost the money, but nobody could steal the crown.`, "bad");
    }
    if (dunces.length) this.addFeed(`Dunce hat for ${dunces.map((p) => p.name).join(", ")}`, "bad");
    this.setPhase("jackpot_reveal", this.paced("jackpotReveal"), this.gameOver);
  }

  gameOver() {
    this.question = null;
    this.reveal = null;
    this.setPhase("game_over", null, null);
  }

  standings() {
    // Champion first, then the Final winner if their crown was stolen, then whoever lasted longest, then score.
    const order = (p) =>
      p.id === this.champion ? Infinity : p.id === this.crownedChampion ? Number.MAX_SAFE_INTEGER : p.outAt ?? (p.status === "out" ? 0 : -1);
    return [...this.list]
      .filter((p) => p.status !== "spectator")
      .sort((a, b) => order(b) - order(a) || b.score - a.score)
      .map((p) => p.id);
  }

  // ───────────────────────────── view ─────────────────────────────

  publicPlayer(p) {
    const inQuestion = QUESTION_PHASES.includes(this.phase);
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      connected: p.isBot || p.connected,
      score: p.score,
      status: p.status,
      outRound: p.outRound,
      frozen: p.frozen,
      freezeNext: p.freezeNext,
      answered: inQuestion ? !!p.answer : this.phase === "grid_ask" ? !!p.grid && p.grid.answer !== null : false,
      lives: p.lives,
      dunce: p.dunce,
      grid: p.grid ? { status: p.grid.status, found: p.grid.found, picks: p.grid.picks.length } : null,
      stats: p.stats,
      audience: this.isAudience(p),
      predictPoints: p.predict.points,
      predictHits: p.predict.hits,
    };
  }

  bestPredictor() {
    const best = [...this.list].sort((a, b) => b.predict.points - a.predict.points)[0];
    return best && best.predict.points > 0 ? best.id : null;
  }

  viewFor(token) {
    const me = this.players.get(token);
    const showQuestion = this.question && (QUESTION_PHASES.includes(this.phase) || REVEAL_PHASES.includes(this.phase));

    let grid = null;
    if (this.grid && ["grid_play", "grid_ask", "grid_reveal"].includes(this.phase)) {
      const revealAll = this.phase === "grid_reveal";
      const mine = me && me.grid;
      grid = {
        lead: this.grid.lead,
        // The second half of the question stays secret until part two.
        ask: this.phase === "grid_play" ? null : this.grid.ask,
        impossibleCount: this.grid.impossibleCount,
        tiles: this.grid.tiles.map((t, i) => {
          const pickedByMe = mine ? mine.picks.includes(i) : false;
          return {
            text: t.text,
            picked: pickedByMe,
            impossible: revealAll || pickedByMe ? t.impossible : null,
            correct: revealAll ? !!t.correct : null,
            why: revealAll && t.impossible ? t.why : null,
            answeredByMe: mine ? mine.answer === i : false,
          };
        }),
        mine: mine ? { status: mine.status, found: mine.found, picks: mine.picks, answer: mine.answer } : null,
      };
    }

    return {
      code: this.code,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      phaseDuration: this.phaseDuration,
      serverNow: Date.now(),
      hostId: this.hostId,
      youId: me ? me.id : null,
      settings: this.settings,
      settingLimits: SETTING_LIMITS,
      settingDefaults: DEFAULT_SETTINGS,
      categories: this.phase === "lobby" ? Room.categoryList(this.bank) : null,
      categoryCheck: this.phase === "lobby" ? this.categoryCheck() : null,
      paces: PACES.map((value, i) => ({ value, name: PACE_NAMES[i] })),
      paused: !!this.paused,
      canSkip: !!me && me.id === this.hostId && this.canSkip(),
      streamKey: me && me.id === this.hostId ? this.streamKey : null,
      flag: (() => {
        const q = me && !me.isBot ? this.flaggable() : null;
        if (!q) return null;
        return { reasons: FLAG_REASONS, mine: this.flags.get(q.id)?.by.get(me.id)?.reason || null };
      })(),
      flagReport: me && me.id === this.hostId && this.flags.size && ["lobby", "game_over"].includes(this.phase) ? this.flagReport() : null,
      skipEndsQuestion: Room.ANSWERING_PHASES.includes(this.phase),
      pausedRemaining: this.paused ? this.pausedRemaining : null,
      pot: this.pot,
      progress: {
        r1Index: this.r1Index,
        r1Total: this.settings.qualifierQuestions,
        gridIndex: this.gridIndex,
        gridTotal: this.settings.gridRounds,
        finalIndex: this.finalIndex,
        finalMax: FINAL_MAX_QUESTIONS,
        finalStartCount: this.finalStartCount || 0,
      },
      players: this.list.map((p) => this.publicPlayer(p)),
      question: showQuestion ? { text: this.question.text, options: this.question.options, hard: this.question.hard } : null,
      myAnswer: me && me.answer ? me.answer.choice : null,
      canAnswer: me ? this.eligibleToAnswer(me) && !me.answer && !this.earlyScheduled : false,
      reveal: this.reveal,
      grid,
      summary: this.summary,
      champion: this.champion,
      crownedChampion: this.crownedChampion,
      prize: this.prize,
      jackpotChoice: this.jackpotChoice,
      standings: this.phase === "game_over" ? this.standings() : null,
      bestPredictor: this.phase === "game_over" ? this.bestPredictor() : null,
      // How many audience members back each contestant (public, adds a bit of pressure).
      backing: this.list.reduce((acc, p) => {
        if (p.predict.champion && p.status !== "playing") acc[p.predict.champion] = (acc[p.predict.champion] || 0) + 1;
        return acc;
      }, {}),
      championPickValue: this.championPickValue(),
      audience: me
        ? {
            isAudience: this.isAudience(me),
            points: me.predict.points,
            champion: me.predict.champion,
            championValue: me.predict.championValue,
            championResult: me.predict.championResult,
            canPickChampion: this.canPickChampion(me),
            answer: me.predict.answer,
            canPlayAlong:
              QUESTION_PHASES.includes(this.phase) && this.isAudience(me) && !me.predict.answer,
            gridCall: me.predict.gridCall,
            gridResult: me.predict.gridResult,
            canGridCall: this.phase === "grid_play" && !this.earlyScheduled && this.isAudience(me),
            jackpotCall: me.predict.jackpotCall,
            jackpotResult: me.predict.jackpotResult,
            canJackpotCall: this.phase === "jackpot_decision" && this.isAudience(me) && !me.predict.jackpotCall,
          }
        : null,
      feed: this.feed,
    };
  }
}

/**
 * What the stream view shows: the game as seen by nobody in particular, so no
 * player's picks or answers appear before the reveal. Only public data is in
 * a snapshot built without a player (see viewFor).
 */
Room.prototype.viewForStream = function viewForStream() {
  return { ...this.viewFor(null), stream: true };
};

/** The categories and their topics, with how many questions and grids each topic has. */
Room.categoryList = function categoryList(bank) {
  const counts = bank.topicCounts();
  return CATEGORIES.map((c) => ({
    id: c.id,
    name: c.name,
    topics: Object.entries(c.topics).map(([id, name]) => ({ id, name, questions: counts[id]?.questions || 0, grids: counts[id]?.grids || 0 })),
  }));
};

/** Checks a stream link's key, in constant time. */
Room.prototype.isStreamKey = function isStreamKey(key) {
  if (typeof key !== "string" || key.length !== this.streamKey.length) return false;
  return crypto.timingSafeEqual(Buffer.from(key), Buffer.from(this.streamKey));
};

module.exports = { Room, DEFAULT_SETTINGS, BASE_TIMINGS, FINAL_MAX_QUESTIONS, MAX_LIVES, PACES, AUDIENCE, cleanName };
