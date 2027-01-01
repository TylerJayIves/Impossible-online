require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const cors = require("cors");
const { Server } = require("socket.io");
const { pool } = require("./db");
const { QuestionBank } = require("./game/questionBank");
const { RoomRegistry } = require("./game/rooms");
const { FlagStore } = require("./db/flags");
const crypto = require("crypto");

const PORT = process.env.PORT || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "*";
const TIMING_SCALE = Number(process.env.TIMING_SCALE) || 1; // e.g. 0.3 to speed up testing
const REACTIONS = ["👏", "😱", "😂", "🔥", "🤯", "💀"];

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: CLIENT_ORIGIN, methods: ["GET", "POST"] } });

const bank = new QuestionBank();
const flagStore = new FlagStore(pool);
const rooms = new RoomRegistry({ io, bank, flagStore, timingScale: TIMING_SCALE });

app.get("/api/health", (req, res) => {
  res.json({ ok: true, questions: bank.stats(), flagStorage: flagStore.ready, ...rooms.stats() });
});

/**
 * Every flagged question, for the /flags page and `npm run flags`. Needs the
 * ADMIN_KEY set on the server, sent as "Authorization: Bearer <key>". Without
 * an ADMIN_KEY, or without a database, this doesn't exist.
 */
const adminKey = () => process.env.ADMIN_KEY || "";
const isAdmin = (req) => {
  const sent = Buffer.from(String(req.get("authorization") || "").replace(/^Bearer\s+/i, ""));
  const key = Buffer.from(adminKey());
  return key.length > 0 && sent.length === key.length && crypto.timingSafeEqual(sent, key);
};
app.get("/api/flags", async (req, res) => {
  if (!adminKey()) return res.status(404).json({ error: "Flag reports are switched off. Set ADMIN_KEY on the server to use them." });
  if (!isAdmin(req)) return res.status(401).json({ error: "That admin key isn't right." });
  if (!flagStore.ready) return res.status(503).json({ error: "No database is connected, so flags aren't being saved. Set DATABASE_URL on the server." });
  const days = Number(req.query.days);
  const since = days > 0 ? new Date(Date.now() - days * 86400000) : null;
  try {
    res.json({ flags: await flagStore.report({ since }) });
  } catch (err) {
    console.error("Flag report failed:", err.message);
    res.status(500).json({ error: "Couldn't read the flags from the database." });
  }
});

const isToken = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(t);
const reply = (ack, payload) => (typeof ack === "function" ? ack(payload) : undefined);

io.on("connection", (socket) => {
  let lastReaction = 0;

  /** Resolves the room + token this socket is bound to. */
  const ctx = () => {
    const room = rooms.get(socket.data.code);
    if (!room || !room.players.has(socket.data.token)) return null;
    return { room, token: socket.data.token };
  };

  const bind = (room, token, name, ack) => {
    // A socket belongs to at most one room.
    if (socket.data.code && socket.data.code !== room.code) {
      const prev = rooms.get(socket.data.code);
      prev?.disconnect(socket.data.token);
      socket.leave(socket.data.code);
    }
    const { player, error } = room.join({ token, name, socketId: socket.id });
    if (error) return reply(ack, { error });
    socket.data.code = room.code;
    socket.data.token = token;
    socket.join(room.code);
    reply(ack, { ok: true, code: room.code });
    socket.emit("state", room.viewFor(token));
    return player;
  };

  socket.on("createRoom", ({ name, token } = {}, ack) => {
    if (!isToken(token)) return reply(ack, { error: "Bad session, please refresh." });
    if (!String(name || "").trim()) return reply(ack, { error: "Please enter a name." });
    const room = rooms.create();
    bind(room, token, name, ack);
  });

  socket.on("joinRoom", ({ code, name, token } = {}, ack) => {
    if (!isToken(token)) return reply(ack, { error: "Bad session, please refresh." });
    const room = rooms.get(code);
    if (!room) return reply(ack, { error: "No game found with that code." });
    bind(room, token, name, ack);
  });

  /** Silent re-attach after a refresh or dropped connection. */
  socket.on("resume", ({ code, token } = {}, ack) => {
    const room = rooms.get(code);
    if (!room || !isToken(token) || !room.players.has(token)) return reply(ack, { error: "expired" });
    bind(room, token, undefined, ack);
  });

  socket.on("leaveRoom", (_, ack) => {
    const c = ctx();
    if (c) {
      c.room.leave(c.token);
      socket.leave(c.room.code);
    }
    socket.data.code = null;
    reply(ack, { ok: true });
  });

  const hostAction = (event, fn) =>
    socket.on(event, (payload = {}, ack) => {
      const c = ctx();
      if (!c) return reply(ack, { error: "You're not in a game." });
      reply(ack, fn(c, payload));
    });

  hostAction("updateSettings", ({ room, token }, patch) => room.updateSettings(token, patch));
  hostAction("addBot", ({ room, token }) => room.addBot(token));
  hostAction("pause", ({ room, token }) => room.pause(token));
  hostAction("resume", ({ room, token }) => room.resume(token));
  hostAction("skip", ({ room, token }) => room.skip(token));
  hostAction("startGame", ({ room, token }) => room.start(token));
  hostAction("playAgain", ({ room, token }) => room.playAgain(token));
  hostAction("kick", ({ room, token }, { playerId }) => {
    const res = room.kick(token, playerId);
    if (res.kickedSocketId) {
      const s = io.sockets.sockets.get(res.kickedSocketId);
      if (s) {
        s.data.code = null;
        s.leave(room.code);
        s.emit("kicked");
      }
    }
    return { ok: res.ok, error: res.error };
  });
  hostAction("answer", ({ room, token }, { choice }) => room.answer(token, choice));
  hostAction("flagQuestion", ({ room, token }, { reason }) => room.flagQuestion(token, reason));
  hostAction("gridPick", ({ room, token }, { index }) => room.gridPick(token, index));
  hostAction("gridBank", ({ room, token }) => room.gridBank(token));
  hostAction("gridAnswer", ({ room, token }, { index }) => room.gridAnswer(token, index));
  hostAction("predictChampion", ({ room, token }, { playerId }) => room.predictChampion(token, playerId));
  hostAction("audienceAnswer", ({ room, token }, { choice }) => room.audienceAnswer(token, choice));
  hostAction("predictGrid", ({ room, token }, { playerId }) => room.predictGrid(token, playerId));
  hostAction("predictJackpot", ({ room, token }, { gamble }) => room.predictJackpot(token, !!gamble));
  hostAction("jackpotDecision", ({ room, token }, { gamble }) => room.jackpotDecision(token, !!gamble));

  // The host's stream view: read-only, spoiler-free, and not a player.
  socket.on("watchRoom", ({ code, key } = {}, ack) => {
    const room = rooms.get(code);
    if (!room || !room.isStreamKey(key)) return reply(ack, { error: "This stream link has expired. Open a new one from the game." });
    socket.data.watching = room.code;
    socket.join(RoomRegistry.streamChannel(room.code));
    socket.join(room.code); // for emoji reactions
    reply(ack, { ok: true });
    socket.emit("state", room.viewForStream());
  });

  socket.on("react", ({ emoji } = {}, ack) => {
    const c = ctx();
    reply(ack, { ok: true });
    if (!c || !REACTIONS.includes(emoji)) return;
    const now = Date.now();
    if (now - lastReaction < 600) return;
    lastReaction = now;
    const p = c.room.players.get(c.token);
    io.to(c.room.code).emit("reaction", { playerId: p.id, emoji, id: `${p.id}-${now}` });
  });

  socket.on("disconnect", () => {
    const c = ctx();
    if (c) {
      const p = c.room.players.get(c.token);
      // Only mark as gone if this socket is still the player's active one.
      if (p && p.socketId === socket.id) c.room.disconnect(c.token);
    }
  });
});

// Serve the built React app in production (npm run build in ../frontend).
const buildDir = path.join(__dirname, "../frontend/build");
if (fs.existsSync(buildDir)) {
  app.use(express.static(buildDir));
  app.get("*", (req, res) => res.sendFile(path.join(buildDir, "index.html")));
}

async function main() {
  if (pool) await Promise.all([bank.loadFromDatabase(pool), flagStore.init()]);
  const s = bank.stats();
  console.log(`📚 Question bank: ${s.qualifiers} questions, ${s.grids} grids (${s.source})`);
  server.listen(PORT, () => console.log(`🚀 Impossible Online server running on port ${PORT}`));
}

if (require.main === module) main();

module.exports = { app, server, io, rooms, bank, flagStore };
