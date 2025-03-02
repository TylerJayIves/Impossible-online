const { getGridQuestion } = require("./db");

let players = [];
let gridQuestion = null;
let currentRound = 2;
function setupGridRound(io, playerList) {
  players = playerList; // ✅ Use the correct reference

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
      console.log("📥 Submitting Grid Answers...");

      let playerIndex = players.findIndex((p) => p.userId === playerId);

      if (playerIndex === -1) {
        console.log(`❌ Player not found: ${playerId}`);
        console.log(
          `📋 Current Players:`,
          players.map((p) => ({ userId: p.userId, name: p.name }))
        );
        return;
      }

      console.log(`🎯 Storing Grid Answers for ${players[playerIndex].name}`);
      players[playerIndex].selectedAnswers = answers; // ✅ Store answers properly

      io.emit("updatePlayers", players);
      processGridAnswers(io, players, playerId, answers); // ✅ Process the answers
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
function processGridAnswers(io, players, userId, selectedAnswers) {
  console.log("Process grid answers starting...");

  console.log(
    `📋 Current Players:`,
    players.map((p) => ({ userId: p.userId, name: p.name }))
  );

  let playerIndex = players.findIndex((p) => p.userId === userId);
  if (playerIndex === -1) {
    console.log(`❌ Player not found: ${userId}`);
    return;
  }

  let player = players[playerIndex];
  console.log(`🔍 Found Player: ${player.name}`);

  if (player.hasSubmittedGrid) {
    console.log(
      `⚠️ Player ${player.name} already submitted! Ignoring duplicate.`
    );
    return;
  }

  // ✅ Store selected answers but do not apply scores yet
  player.hasSubmittedGrid = true;
  player.selectedAnswers = selectedAnswers;

  console.log(`✅ Player's Submitted Answers:`, selectedAnswers);

  // ✅ Check if all players have submitted
  if (players.every((p) => p.hasSubmittedGrid)) {
    console.log(
      "🏁 All players have submitted Grid Round answers. Processing scores together..."
    );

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

      console.log(`🚀 Correct Impossible Answers:`, impossibleAnswers);
      console.log(`✅ Correct Answer:`, gridQuestion.answer_1);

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

      console.log(`🔢 Score Change for ${p.name}: ${scoreChange} points`);
      p.points += scoreChange; // ✅ Apply score change

      // ✅ Store results for frontend
      results.push({
        userId: p.userId,
        scoreChange,
        correctSelections,
        incorrectSelections,
        incorrectPenalty,
      });

      console.log(`📊 Updated Player Score for ${p.name}: ${p.points} points`);
    });

    // ✅ Emit **all results at once** to ensure players see them at the same time
    io.emit("gridRoundResults", results);

    // ✅ Emit `updatePlayers` to refresh leaderboard
    io.emit("updatePlayers", players);

    // ✅ **Wait 5 seconds before moving to next round** so players can see results
    setTimeout(() => {
      console.log("🏁 Moving to next round...");
      players = players.map((p) => ({ ...p, hasSubmittedGrid: false }));
      io.emit("roundTransition", { nextRound: 3 });
    }, 5000);
  } else {
    console.log(
      `⏳ Waiting for all players to submit... (${
        players.filter((p) => !p.hasSubmittedGrid).length
      } remaining)`
    );
  }
}

module.exports = { setupGridRound, startGridRound, processGridAnswers };
