const { getGridQuestion } = require("./db");

let players = [];
let gridQuestion = null;
let currentRound = 2;

function setupGridRound(io, playerList) {
  players = playerList; // Reference players array from main server

  io.on("connection", (socket) => {
    socket.on("selectGridAnswer", ({ playerId, answer }) => {
      players = players.map((player) => {
        if (player.id === playerId && player.selectedAnswers.length < 5) {
          return {
            ...player,
            selectedAnswers: [...player.selectedAnswers, answer],
          };
        }
        return player;
      });
      io.emit("updatePlayers", players);
    });

    socket.on("submitGridAnswers", (playerId) => {
      processGridAnswers(io, playerId);
    });
  });
}

async function startGridRound(io) {
  console.log("📢 Starting Round 2 (Grid Round)...");
  await sendGridQuestion(io);
}

async function sendGridQuestion(io) {
  try {
    gridQuestion = await getGridQuestion();
    if (gridQuestion) {
      console.log("📋 Sending Grid Question:", gridQuestion);

      // Reset player selections
      players = players.map((player) => ({
        ...player,
        selectedAnswers: [],
      }));

      io.emit("newGridQuestion", { grid: gridQuestion, round: currentRound });
    }
  } catch (error) {
    console.error("❌ Error fetching grid question:", error);
  }
}

function processGridAnswers(io, playerId) {
  let player = players.find((p) => p.id === playerId);
  if (!player) return;

  let scoreChange = 0;
  let correctSelections = 0;
  let incorrectSelections = 0;

  player.selectedAnswers.forEach((answer) => {
    if (gridQuestion.impossible_answers.includes(answer)) {
      scoreChange += 20;
      correctSelections++;
    } else {
      scoreChange -= 10;
      incorrectSelections++;
    }
  });

  if (correctSelections === 5) {
    scoreChange += 20; // Bonus for getting all 5 correct
  }

  player.points += scoreChange;
  io.emit("updatePlayers", players);
  io.emit("gridRoundResults", {
    playerId,
    scoreChange,
    correctSelections,
    incorrectSelections,
  });

  // Check if all players have submitted answers
  if (players.every((p) => p.selectedAnswers.length === 5)) {
    console.log(
      "🏁 All players submitted Grid Round answers. Moving to next round..."
    );
    io.emit("roundTransition", { nextRound: 3 });
  }
}

module.exports = { setupGridRound, startGridRound };
