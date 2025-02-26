const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
require("dotenv").config();
const path = require("path");
const { pool, getRandomQuestion } = require("./db");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

let players = [];
let currentQuestion = null;
const QUESTION_DELAY = 5000; // ⏳ 5-second delay before next question

const PORT = process.env.PORT || 5000;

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
      points: 0,
      skipped: false,
      skippedRounds: 0,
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
      console.log("🚀 All players ready! Fetching first question...");
      sendNewQuestion();
    }
  });

  socket.on("submitAnswer", ({ playerId, answer }) => {
    console.log(`📩 Answer received from ${playerId}: ${answer}`);
    players = players.map((player) => {
      if (player.id === playerId) {
        if (player.skipped) {
          console.log(`⏭ Player ${player.name} is skipping this round.`);
          return player;
        }
        return { ...player, answer };
      }
      return player;
    });
    console.log("📋 Updated Players with Answers:", players);
    const activePlayers = players.filter((p) => !p.skipped);
    if (
      activePlayers.length === 0 ||
      activePlayers.every((player) => player.answer !== null)
    ) {
      console.log(
        "✅ All active players have submitted answers. Processing results..."
      );
      processAnswers();
    }
  });

  socket.on("disconnect", () => {
    console.log(`🔴 Player Disconnected - ID: ${socket.id}`);
    players = players.filter((player) => player.id !== socket.id);
    io.emit("updatePlayers", players);
  });
});

async function sendNewQuestion() {
  try {
    currentQuestion = await getRandomQuestion();
    if (currentQuestion) {
      console.log("📋 Preparing next question...");
      players = players.map((player) => {
        if (player.skipped && player.skippedRounds >= 1) {
          console.log(`🔓 Player ${player.name} is now unblocked.`);
          return { ...player, skipped: false, skippedRounds: 0, answer: null };
        }
        return {
          ...player,
          answer: null,
          skippedRounds: player.skipped ? player.skippedRounds + 1 : 0,
        };
      });
      io.emit("updatePlayers", players);
      console.log("📋 New Question sent:", currentQuestion);
      io.emit("newQuestion", currentQuestion);
    } else {
      console.log("❌ No more questions available.");
    }
  } catch (error) {
    console.error("❌ Error fetching new question:", error);
  }
}

function processAnswers() {
  if (!currentQuestion) {
    console.error("❌ No active question! Skipping processing.");
    return;
  }
  const { impossible_answer, correct_answer } = currentQuestion;
  const playersWhoPickedImpossible = players.filter(
    (player) => player.answer === impossible_answer
  );
  const allPlayersPickedImpossible =
    playersWhoPickedImpossible.length === players.length;
  players = players.map((player) => {
    if (player.answer === impossible_answer) {
      return {
        ...player,
        points: player.points - 10,
        skipped: !allPlayersPickedImpossible,
        skippedRounds: player.skipped ? player.skippedRounds : 0,
      };
    } else if (player.answer === correct_answer) {
      return { ...player, points: player.points + 10, skippedRounds: 0 };
    }
    return player;
  });
  console.log("📊 Updated Player Scores:", players);
  io.emit("updatePlayers", players);
  io.emit("roundResults", players);
  let countdown = QUESTION_DELAY / 1000;
  const countdownInterval = setInterval(() => {
    io.emit("countdown", { timeLeft: countdown });
    console.log(`⏳ Next question in: ${countdown} seconds`);
    countdown -= 1;
    if (countdown <= 0) clearInterval(countdownInterval);
  }, 1000);
  setTimeout(() => {
    console.log("📢 Sending next question now...");
    sendNewQuestion();
  }, QUESTION_DELAY + 1000);
}

// ✅ Serve React frontend
app.use(express.static(path.join(__dirname, "../frontend/build")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/build", "index.html"));
});

server.listen(PORT, () => console.log(`🚀 Server is running on PORT: ${PORT}`));
