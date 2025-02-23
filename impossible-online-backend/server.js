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
      skippedRounds: 0,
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
        if (player.skipped) {
          console.log(`⏭ Player ${player.name} is skipping this round.`);
          return player; // ✅ Keep skipped status unchanged
        }
        return { ...player, answer };
      }
      return player;
    });

    console.log("📋 Updated Players with Answers:", players);

    // ✅ Check if all **active (not skipped)** players have answered
    const activePlayers = players.filter((p) => !p.skipped);
    if (
      activePlayers.length === 0 || // ✅ If all players are blocked, proceed anyway
      activePlayers.every((player) => player.answer !== null)
    ) {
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
      console.log("📋 Preparing next question...");

      // ✅ First, update player states (UNBLOCK before sending the question)
      players = players.map((player) => {
        if (player.skipped && player.skippedRounds >= 1) {
          console.log(`🔓 Player ${player.name} is now unblocked.`);
          return {
            ...player,
            skipped: false, // ✅ Unblock player
            skippedRounds: 0, // ✅ Reset skipped round counter
            answer: null, // ✅ Ensure they can answer the next question
          };
        }

        return {
          ...player,
          answer: null, // ✅ Reset answer for all players
          skippedRounds: player.skipped ? player.skippedRounds + 1 : 0, // ✅ Increment after skipping
        };
      });

      // ✅ Emit `updatePlayers` so the frontend knows who is unblocked BEFORE the new question
      io.emit("updatePlayers", players);

      // ✅ Now send the new question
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

  // ✅ Count how many players picked the impossible answer
  const playersWhoPickedImpossible = players.filter(
    (player) => player.answer === impossible_answer
  );

  // ✅ If **ALL** players picked the impossible answer, no one gets blocked
  const allPlayersPickedImpossible =
    playersWhoPickedImpossible.length === players.length;

  // ✅ Process player answers
  players = players.map((player) => {
    if (player.answer === impossible_answer) {
      console.log(`🚨 Player ${player.name} chose an IMPOSSIBLE answer!`);

      console.log(
        "Did all players pick impossible?",
        allPlayersPickedImpossible
      );

      return {
        ...player,
        points: player.points - 10, // ✅ Deduct 10 points
        skipped: allPlayersPickedImpossible ? false : true, // ✅ Block only if NOT everyone picked it
        skippedRounds: player.skipped ? player.skippedRounds : 0, // ✅ Do NOT increment here!
      };
    } else if (player.answer === correct_answer) {
      return {
        ...player,
        points: player.points + 10, // ✅ Add points for correct answers
        skippedRounds: 0, // ✅ Reset skipped rounds if they answer correctly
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
