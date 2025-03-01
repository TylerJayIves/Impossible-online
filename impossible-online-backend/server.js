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

const QUESTION_DELAY = 5000; // ⏳ 5-second delay before next question

const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

io.on("connection", (socket) => {
  console.log(`🔵 Player connected. ID = ${socket.id}`);
  // ✅ Check if player is reconnecting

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
    console.log(`🟢 Player joined: ${name} (User ID: ${userId})`);
  });

  socket.on("submitGridAnswers", ({ userId, answers }) => {
    console.log(`📥 Player ${userId} submitted Grid Answers:`, answers);

    let playerIndex = players.findIndex((p) => p.userId === userId);

    if (playerIndex === -1) {
      console.log(`❌ Player not found: ${userId}`);
      console.log(
        `📋 Current Players:`,
        players.map((p) => ({
          userId: p.userId,
          socketId: p.socketId,
          name: p.name,
        }))
      );
      return;
    }

    console.log(`🎯 Storing Grid Answers for ${players[playerIndex].name}`);
    players[playerIndex].selectedAnswers = answers; // ✅ Store Grid Answers properly

    io.emit("updatePlayers", players);
    processGridAnswers(io, players, userId, answers);
  });

  socket.on("playerReady", async () => {
    console.log(`✅ Player Ready: Socket ID = ${socket.id}`);

    players = players.map((player) => {
      if (player.socketId === socket.id) {
        // ✅ Find by current socket ID
        console.log(`🎯 Marking Player Ready: ${player.name}`);
        return { ...player, ready: true }; // ✅ Update ready status
      }
      return player;
    });

    io.emit("updatePlayers", players);

    // ✅ If all players are ready, start the game
    if (players.length > 1 && players.every((player) => player.ready)) {
      console.log("🚀 All players ready! Fetching first question...");
      sendNewQuestion();
    }
  });
  socket.on("submitAnswer", ({ playerId, answer }) => {
    console.log(`📩 Answer received from ${playerId}: ${answer}`);

    let playerIndex = players.findIndex((player) => player.userId === playerId);

    if (playerIndex === -1) {
      console.log(`❌ Player not found: ${playerId}`);
      console.log(
        `📋 Current Players:`,
        players.map((p) => ({
          userId: p.userId,
          socketId: p.socketId,
          name: p.name,
        }))
      );
      return;
    }

    console.log(
      `🎯 Storing answer for ${players[playerIndex].name}: ${answer}`
    );
    players[playerIndex].answer = answer; // ✅ Store answer properly

    console.log("📋 Updated Players with Answers:", players);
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
    console.log("🚀 Starting Grid Round (Calling sendGridQuestion)...");
    startGridRound(io); // ✅ Call the function to send the Grid Round question
  }, 100);
}
async function sendNewQuestion() {
  // Check if we've reached the end of Round 1
  if (currentRound === 1 && questionCount >= 3) {
    // SWITCHED TO 3 FOR DEBUGGING, REMEMBER TO RETURN TO 15!!!!!!! 27/02/2025
    startRound2();
    return;
  }

  try {
    currentQuestion = await getRandomQuestion();
    if (currentQuestion) {
      questionCount++; // Increment question count
      console.log(
        `📋 Sending Question ${questionCount} for Round ${currentRound}`
      );

      io.emit("questionCount", { count: questionCount, round: currentRound });

      // ✅ FIX: Unblock players who were blocked for one round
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
