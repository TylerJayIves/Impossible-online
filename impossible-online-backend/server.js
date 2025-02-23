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

  // ✅ Handle player joining
  socket.on("joinGame", (name) => {
    if (!name.trim()) return;

    players.push({
      id: socket.id,
      name,
      ready: false,
      answer: null,
      points: 0,
      skipped: false,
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

    // ✅ Start game if all players are ready
    if (players.length > 1 && players.every((player) => player.ready)) {
      console.log("🚀 All players ready! Fetching first question...");
      sendNewQuestion();
    }
  });

  // ✅ Handle answer submissions
  socket.on("submitAnswer", ({ playerId, answer }) => {
    console.log(`📩 Answer received from ${playerId}: ${answer}`);

    players = players.map((player) => {
      if (player.id === playerId) {
        // Prevent answering if skipped
        if (player.skipped) {
          console.log(`⏭ Player ${player.name} is skipping this round.`);
          return { ...player, skipped: false }; // Reset skipping status after skipping one round
        }
        return { ...player, answer };
      }
      return player;
    });

    console.log("📋 Updated Players with Answers:", players);

    // ✅ Check if all non-skipped players have answered
    const activePlayers = players.filter((p) => !p.skipped);
    if (activePlayers.every((player) => player.answer !== null)) {
      console.log(
        "✅ All active players have submitted answers. Processing results..."
      );

      processAnswers();
    }
  });

  // ✅ Handle player disconnecting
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
      console.log("📋 New Question sent:", currentQuestion);

      // ✅ Reset answers but KEEP players blocked if they were skipped in the last round
      players = players.map((player) => ({
        ...player,
        answer: null,
        skipped: player.skipped, // ✅ Maintain skipped status for one round
      }));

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

  // ✅ Process player answers
  players = players.map((player) => {
    if (player.answer === impossible_answer) {
      console.log(`🚨 Player ${player.name} chose an IMPOSSIBLE answer!`);
      return {
        ...player,
        points: player.points - 10, // ✅ Deduct 10 points
        skipped: true, // ✅ Block player from next round
      };
    } else if (player.answer === correct_answer) {
      return {
        ...player,
        points: player.points + 10, // ✅ Add points for correct answers
      };
    }
    return player; // Wrong but not impossible answers get no points
  });

  console.log("📊 Updated Player Scores:", players);

  // ✅ Emit `updatePlayers` to reflect updated scores & skipped status
  io.emit("updatePlayers", players);
  io.emit("roundResults", players);

  // ✅ Countdown before the next question
  let countdown = QUESTION_DELAY / 1000;
  const countdownInterval = setInterval(() => {
    io.emit("countdown", { timeLeft: countdown });
    console.log(`⏳ Next question in: ${countdown} seconds`);
    countdown -= 1;
    if (countdown <= 0) clearInterval(countdownInterval);
  }, 1000);

  // ✅ Send next question after countdown
  setTimeout(sendNewQuestion, QUESTION_DELAY + 1000);
}

// ✅ Serve React frontend
app.use(express.static(path.join(__dirname, "../frontend/build")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/build", "index.html"));
});

server.listen(PORT, () => console.log(`🚀 Server is running on PORT: ${PORT}`));
