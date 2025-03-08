const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
require("dotenv").config();
const path = require("path");
const { pool, getRandomQuestion } = require("./db");
const { startGridRound, processGridAnswers } = require("./roundtwo"); // Ensure it's imported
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
let questionCount = 0;
let currentRound = 1;

const QUESTION_DELAY = 5000; //

const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

io.on("connection", (socket) => {
  // ✅ Check if this player has a `userId` from previous connection
  const reconnectedPlayer = players.find(
    (p) => p.userId === socket.handshake.query.userId
  );
  if (reconnectedPlayer) {
    console.log(
      `♻️ Reconnecting player ${reconnectedPlayer.name} with new socket ID.`
    );
    reconnectedPlayer.socketId = socket.id; // ✅ Update to new socket ID
    return;
  }
  socket.on("joinGame", ({ name, userId }) => {
    if (!name.trim()) return;

    const existingPlayer = players.find((p) => p.userId === userId);

    if (!existingPlayer) {
      players.push({
        socketId: socket.id, // ✅ Track socket ID
        userId, // ✅ Persist this across rounds
        name,
        ready: false,
        answer: null,
        points: 0,
        skipped: false,
        skippedRounds: 0,
      });
    }

    io.emit("updatePlayers", players);
  });

  socket.on("submitGridAnswers", ({ userId, answers }) => {
    let playerIndex = players.findIndex((p) => p.userId === userId);

    if (playerIndex === -1) {
      console.log(`❌ Player not found: ${userId}`);
      return;
    }
    players[playerIndex].selectedAnswers = answers; // ✅ Store Grid Answers properly

    io.emit("updatePlayers", players);
    processGridAnswers(io, players, userId, answers);
  });

  socket.on("resetServer", () => {
    // Reset all game variables
    players = [];
    currentQuestion = null;
    questionCount = 0;
    currentRound = 1;

    io.emit("updatePlayers", players);
    io.emit("resetGame");
  });

  socket.on("playerReady", async () => {
    players = players.map((player) => {
      if (player.socketId === socket.id) {
        // ✅ Find by current socket ID
        return { ...player, ready: true }; // ✅ Update ready status
      }
      return player;
    });

    io.emit("updatePlayers", players);

    // ✅ If all players are ready, start the game
    if (players.length > 1 && players.every((player) => player.ready)) {
      sendNewQuestion();
    }
  });
  socket.on("submitAnswer", ({ playerId, answer }) => {
    let playerIndex = players.findIndex((player) => player.userId === playerId);

    if (playerIndex === -1) {
      console.log(`❌ Player not found: ${playerId}`);
      return;
    }
    players[playerIndex].answer = answer; // ✅ Store answer properly

    io.emit("updatePlayers", players);

    // ✅ Check if all players have submitted
    const activePlayers = players.filter((p) => !p.skipped);
    if (activePlayers.every((player) => player.answer !== null)) {
      console.log(
        "✅ All active players have submitted answers. Processing results..."
      );
      processAnswers();
    }
  });

  socket.on("disconnect", () => {
    console.log(`🔴 Player Disconnected - ID: ${socket.id}`);
    players = players.filter((player) => player.socketId !== socket.id);
    io.emit("updatePlayers", players);
  });
});

function startRound2() {
  console.log("🏁 Round 1 complete! Moving to Round 2...");

  // Reset question count and update round number
  questionCount = 0;
  currentRound = 2;

  // Notify clients that the round is changing
  io.emit("roundTransition", { nextRound: 2 });

  // Wait a moment before starting the next round
  setTimeout(() => {
    startGridRound(io); // ✅ Call the function to send the Grid Round question
  }, 100);
}
async function sendNewQuestion() {
  // Check if we've reached the end of Round 1
  if (currentRound === 1 && questionCount >= 2) {
    // SWITCHED TO 3 FOR DEBUGGING, REMEMBER TO RETURN TO 15!!!!!!! 27/02/2025
    startRound2();
    return;
  }

  try {
    currentQuestion = await getRandomQuestion();
    if (currentQuestion) {
      questionCount++; // Increment question count

      io.emit("questionCount", { count: questionCount, round: currentRound });

      // ✅ FIX: Unblock players who were blocked for one round
      players = players.map((player) => {
        if (player.skipped && player.skippedRounds >= 1) {
          return { ...player, skipped: false, skippedRounds: 0, answer: null };
        }
        return {
          ...player,
          answer: null,
          skippedRounds: player.skipped ? player.skippedRounds + 1 : 0,
        };
      });

      io.emit("updatePlayers", players);
      io.emit("newQuestion", currentQuestion);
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
  io.emit("updatePlayers", players);
  io.emit("roundResults", players);
  let countdown = QUESTION_DELAY / 1000;
  const countdownInterval = setInterval(() => {
    io.emit("countdown", { timeLeft: countdown });
    countdown -= 1;
    if (countdown <= 0) clearInterval(countdownInterval);
  }, 1000);
  setTimeout(() => {
    sendNewQuestion();
  }, QUESTION_DELAY + 1000);
}

// ✅ Serve React frontend
app.use(express.static(path.join(__dirname, "../frontend/build")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/build", "index.html"));
});

server.listen(PORT, () => console.log(`🚀 Server is running on PORT: ${PORT}`));
