const { getGridQuestion } = require("./db");

let players = [];
let gridQuestion = null;
let currentRound = 2;

function setupGridRound(io, playerList) {
  players = playerList;

  io.on("connection", (socket) => {
    socket.on("selectGridAnswer", ({ playerId, answer }) => {
      players = players.map((player) => {
        if (player.userId === playerId && player.selectedAnswers.length < 5) {
          return {
            ...player,
            selectedAnswers: [...player.selectedAnswers, answer],
          };
        }
        return player;
      });
      io.emit("updatePlayers", players);
    });
    socket.on("submitGridAnswers", ({ playerId, answers }) => {
      let playerIndex = players.findIndex((p) => p.userId === playerId);

      if (playerIndex === -1) {
        return;
      }

      players[playerIndex].selectedAnswers = answers; // ✅ Store answers properly

      io.emit("updatePlayers", players);
      processGridAnswers(io, players, playerId, answers); // ✅ Process the answers
    });
  });
}

async function startGridRound(io) {
  await sendGridQuestion(io);
}

async function sendGridQuestion(io) {
  try {
    gridQuestion = await getGridQuestion(); // Fetch question from DB

    if (!gridQuestion) {
      console.error("❌ No Grid Question retrieved from DB!");
      return;
    }

    // Check if required fields are present
    if (
      !gridQuestion.question ||
      !gridQuestion.answer_1 ||
      !gridQuestion.answer_2 ||
      !gridQuestion.answer_3
    ) {
      console.error("❌ Incomplete Grid Question Data!", gridQuestion);
      return;
    }

    // Reset player selections
    players = players.map((player) => ({
      ...player,
      selectedAnswers: [],
    }));

    // Format and log answers
    const formattedAnswers = [
      gridQuestion.answer_1,
      gridQuestion.answer_2,
      gridQuestion.answer_3,
      gridQuestion.answer_4,
      gridQuestion.answer_5,
      gridQuestion.answer_6,
      gridQuestion.answer_7,
      gridQuestion.answer_8,
      gridQuestion.answer_9,
    ].sort(() => Math.random() - 0.5);

    // Emit the question with properly formatted answers
    io.emit("newGridQuestion", {
      question: gridQuestion.question, // Question text
      answers: formattedAnswers,
      impossible_answers: [
        gridQuestion.impossible_1 ? gridQuestion.answer_1 : null,
        gridQuestion.impossible_2 ? gridQuestion.answer_2 : null,
        gridQuestion.impossible_3 ? gridQuestion.answer_3 : null,
        gridQuestion.impossible_4 ? gridQuestion.answer_4 : null,
        gridQuestion.impossible_5 ? gridQuestion.answer_5 : null,
        gridQuestion.impossible_6 ? gridQuestion.answer_6 : null,
        gridQuestion.impossible_7 ? gridQuestion.answer_7 : null,
        gridQuestion.impossible_8 ? gridQuestion.answer_8 : null,
        gridQuestion.impossible_9 ? gridQuestion.answer_9 : null,
      ].filter(Boolean), // Remove null values
      round: currentRound,
    });
  } catch (error) {
    console.error("❌ Error fetching grid question:", error);
  }
}
function processGridAnswers(io, players, userId, selectedAnswers) {
  let playerIndex = players.findIndex((p) => p.userId === userId);
  if (playerIndex === -1) {
    console.log(`❌ Player not found: ${userId}`);
    return;
  }

  let player = players[playerIndex];
  if (player.hasSubmittedGrid) {
    return;
  }

  // ✅ Store selected answers but do not apply scores yet
  player.hasSubmittedGrid = true;
  player.selectedAnswers = selectedAnswers;

  // ✅ Check if all players have submitted
  if (players.every((p) => p.hasSubmittedGrid)) {
    // ✅ Calculate scores for all players at the same time
    let results = [];

    players.forEach((p) => {
      let scoreChange = 0;
      let correctSelections = 0;
      let incorrectSelections = 0;
      let incorrectPenalty = 0;

      const impossibleAnswers = [
        gridQuestion.impossible_1 ? gridQuestion.answer_1 : null,
        gridQuestion.impossible_2 ? gridQuestion.answer_2 : null,
        gridQuestion.impossible_3 ? gridQuestion.answer_3 : null,
        gridQuestion.impossible_4 ? gridQuestion.answer_4 : null,
        gridQuestion.impossible_5 ? gridQuestion.answer_5 : null,
        gridQuestion.impossible_6 ? gridQuestion.answer_6 : null,
        gridQuestion.impossible_7 ? gridQuestion.answer_7 : null,
        gridQuestion.impossible_8 ? gridQuestion.answer_8 : null,
        gridQuestion.impossible_9 ? gridQuestion.answer_9 : null,
      ].filter(Boolean);

      p.selectedAnswers.forEach((answer) => {
        if (impossibleAnswers.includes(answer)) {
          scoreChange += 10; // ✅ Correct Impossible Answer
          correctSelections++;
        } else if (answer === gridQuestion.answer_1) {
          scoreChange -= 30; // ❌ Selected the correct answer as impossible
          incorrectPenalty++;
        } else {
          incorrectSelections++;
        }
      });
      p.points += scoreChange; // ✅ Apply score change

      // ✅ Store results for frontend
      results.push({
        userId: p.userId,
        scoreChange,
        correctSelections,
        incorrectSelections,
        incorrectPenalty,
      });
    });

    // ✅ Emit **all results at once** to ensure players see them at the same time
    io.emit("gridRoundResults", {
      results: results,
      players: players.map((p) => ({
        userId: p.userId,
        name: p.name,
        points: p.points,
        correctSelections:
          results.find((r) => r.userId === p.userId)?.correctSelections || 0,
        incorrectSelections:
          results.find((r) => r.userId === p.userId)?.incorrectSelections || 0,
        scoreChange:
          results.find((r) => r.userId === p.userId)?.scoreChange || 0,
      })),
    });

    // ✅ Emit `updatePlayers` to refresh leaderboard
    io.emit("updatePlayers", players);

    // ✅ **Wait 5 seconds before moving to next round** so players can see results
    setTimeout(() => {
      players = players.map((p) => ({ ...p, hasSubmittedGrid: false }));
      io.emit("roundTransition", { nextRound: 3 });
    }, 5000);
  }
}

module.exports = { setupGridRound, startGridRound, processGridAnswers };
