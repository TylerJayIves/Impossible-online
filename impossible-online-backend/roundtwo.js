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

  // Ensure grid question is sent
  await sendGridQuestion(io);
}

async function sendGridQuestion(io) {
  try {
    console.log("🔍 Fetching Grid Question from DB...");
    gridQuestion = await getGridQuestion(); // Fetch question from DB

    if (!gridQuestion) {
      console.error("❌ No Grid Question retrieved from DB!");
      return;
    }

    console.log("✅ Grid Question Retrieved:", gridQuestion);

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

    console.log("📋 Sending Grid Question:", {
      question: gridQuestion.question,
      answers: formattedAnswers,
    });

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

    console.log("📨 Grid Question Sent Successfully!");
  } catch (error) {
    console.error("❌ Error fetching grid question:", error);
  }
}
function processGridAnswers(io, playerId, selectedAnswers) {
  let player = players.find((p) => p.id === playerId);
  if (!player) return;

  // 🚀 Prevent duplicate submissions
  if (player.hasSubmittedGrid) {
    console.log(
      `⚠️ Player ${player.name} already submitted! Ignoring duplicate.`
    );
    return;
  }

  player.hasSubmittedGrid = true; // ✅ Mark as submitted

  let scoreChange = 0;
  let correctSelections = 0;
  let incorrectSelections = 0;

  console.log(`📥 Processing answers for ${player.name}:`, selectedAnswers);
  console.log(
    `🚀 Correct Impossible Answers:`,
    gridQuestion.impossible_answers
  );

  selectedAnswers.forEach((answer) => {
    if (gridQuestion.impossible_answers.includes(answer)) {
      scoreChange += 20; // ✅ Correct Impossible Answer
      correctSelections++;
    } else {
      scoreChange -= 10; // ❌ Incorrect Selection
      incorrectSelections++;
    }
  });

  if (correctSelections === 5) {
    scoreChange += 20; // 🎉 Bonus for getting all 5 correct!
  }

  player.points += scoreChange;
  io.emit("updatePlayers", players);
  io.emit("gridRoundResults", {
    playerId,
    scoreChange,
    correctSelections,
    incorrectSelections,
  });

  console.log(
    `📊 Updated Player Score for ${player.name}: ${player.points} points`
  );

  // Check if all players submitted
  if (players.every((p) => p.hasSubmittedGrid)) {
    console.log(
      "🏁 All players submitted Grid Round answers. Moving to next round..."
    );
    io.emit("roundTransition", { nextRound: 3 });
  }
}

module.exports = { setupGridRound, startGridRound, processGridAnswers };
