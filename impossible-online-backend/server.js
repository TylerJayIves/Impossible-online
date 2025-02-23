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
let currentQuestion = null; // ✅ Store current question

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

  // ✅ Handle player joining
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

  // ✅ Handle player ready-up
  socket.on("playerReady", async () => {
    players = players.map((player) =>
      player.id === socket.id ? { ...player, ready: true } : player
    );

    io.emit("updatePlayers", players);

    // ✅ Start the game when all players are ready
    if (players.length > 1 && players.every((player) => player.ready)) {
      console.log("🚀 All players ready! Fetching first question...");

      try {
        currentQuestion = await getRandomQuestion();
        if (currentQuestion) {
          io.emit("newQuestion", currentQuestion);
          console.log("📋 First Question sent:", currentQuestion);
        } else {
          console.error("❌ No question retrieved!");
        }
      } catch (error) {
        console.error("❌ Error fetching question:", error);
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
      console.log("✅ All players have submitted their answers. Processing...");

      if (!currentQuestion) {
        console.error("❌ No active question! Skipping processing.");
        return;
      }

      const { impossible_answer } = currentQuestion;

      // ✅ Process answers and apply elimination logic
      players = players.map((player) => ({
        ...player,
        eliminated: player.answer === impossible_answer,
      }));

      console.log(
        "🚨 Players Eliminated:",
        players.filter((p) => p.eliminated)
      );

      io.emit("roundResults", players);

      // ✅ Check if only one player remains
      const remainingPlayers = players.filter((player) => !player.eliminated);
      if (remainingPlayers.length === 1) {
        io.emit("gameOver", { winner: remainingPlayers[0] });
        console.log(`🏆 Game Over! Winner: ${remainingPlayers[0].name}`);
        return;
      }

      // ✅ Reset answers for the next round
      players = players.map((player) => ({ ...player, answer: null }));

      setTimeout(async () => {
        try {
          currentQuestion = await getRandomQuestion();
          if (currentQuestion) {
            io.emit("newQuestion", currentQuestion);
            console.log("📋 Next Question sent:", currentQuestion);
          } else {
            console.log("❌ No more questions available.");
          }
        } catch (error) {
          console.error("❌ Error fetching next question:", error);
        }
      }, 3000);
    }
  });

  // ✅ Handle player disconnecting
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
