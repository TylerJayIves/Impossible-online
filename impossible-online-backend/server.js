const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
require("dotenv").config();
const path = require("path");
const { pool, getRandomQuestion } = require("./db"); // ✅ Import database functions

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

let players = [];

const PORT = process.env.PORT || 5000;

app.get("/test-db", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({ success: true, time: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use(cors());
app.use(express.json());
io.on("connection", (socket) => {
  console.log(`🔵 Player connected. ID = ${socket.id}`);

  socket.on("joinGame", (name) => {
    if (!name.trim()) return;
    players.push({
      id: socket.id,
      name,
      ready: false,
      answer: null,
      eliminated: false,
    });
    io.emit("updatePlayers", players);
    console.log(`🟢 Player joined: ${name} (ID: ${socket.id})`);
  });

  socket.on("playerReady", async () => {
    players = players.map((player) =>
      player.id === socket.id ? { ...player, ready: true } : player
    );

    io.emit("updatePlayers", players);

    if (players.length > 1 && players.every((player) => player.ready)) {
      console.log("🚀 All players ready! Fetching a question...");
      const question = await getRandomQuestion();
      if (question) {
        io.emit("gameStart", question);
        console.log("📋 Question sent:", question);
      }
    }
  });

  // ✅ Handle answer submissions
  socket.on("submitAnswer", ({ playerId, answer }) => {
    console.log(`📩 Answer received from ${playerId}: ${answer}`);

    players = players.map((player) =>
      player.id === playerId ? { ...player, answer } : player
    );

    console.log("📋 Updated Players with Answers:", players);

    // ✅ Check if all players have answered
    if (players.every((player) => player.answer !== null)) {
      console.log(
        "✅ All players have submitted their answers. Processing results..."
      );

      // ✅ Get the correct question for reference
      const currentQuestion = getRandomQuestion(); // Ensure this is the current question
      const impossibleAnswer = currentQuestion.impossible_answer;

      // ✅ Mark players who selected the "Impossible" answer as eliminated
      players = players.map((player) => ({
        ...player,
        eliminated: player.answer === impossibleAnswer,
      }));

      console.log(
        "🚨 Players Eliminated:",
        players.filter((p) => p.eliminated)
      );

      // ✅ Send updated player status to clients
      io.emit("roundResults", players);

      // ✅ Check if only one player remains
      const remainingPlayers = players.filter((player) => !player.eliminated);
      if (remainingPlayers.length === 1) {
        io.emit("gameOver", { winner: remainingPlayers[0] });
        console.log(`🏆 Game Over! Winner: ${remainingPlayers[0].name}`);
      }
    }
  });

  socket.on("disconnect", () => {
    console.log(`🔴 Player Disconnected - ID: ${socket.id}`);
    players = players.filter((player) => player.id !== socket.id);
    io.emit("updatePlayers", players);
  });
});

// ✅ Serve React frontend
app.use(express.static(path.join(__dirname, "../frontend/build")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/build", "index.html"));
});

server.listen(PORT, () => console.log(`🚀 Server is running on PORT: ${PORT}`));
