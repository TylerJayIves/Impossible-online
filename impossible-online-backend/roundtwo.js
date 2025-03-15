const { getGridQuestion } = require("./db");

let players = [];
let gridQuestion = null;
let currentRound = 2;
let gridQuestionCount = 0;
let gridRoundStage = "impossible_selection"; // Track current stage

const GRID_QUESTION_LIMIT = 4;

function setupGridRound(io, playerList) {
  players = playerList;

  io.on("connection", (socket) => {
    socket.on("selectGridAnswer", ({ playerId, answer }) => {
      if (gridRoundStage !== "impossible_selection") return;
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
    socket.on("submitCorrectAnswer", ({ userId, answer }) => {
      let player = players.find((p) => p.userId === userId);
      if (!player) return;

      let scoreChange = answer === gridQuestion.correct_answer ? 20 : 0;
      player.points += scoreChange;

      io.emit("gridRoundResults", {
        results: players.map((p) => ({
          userId: p.userId,
          name: p.name,
          points: p.points,
          scoreChange: p.userId === userId ? scoreChange : 0,
        })),
      });

      setTimeout(() => {
        gridQuestionCount++;
        if (gridQuestionCount < GRID_QUESTION_LIMIT) {
          sendGridQuestion(io);
        } else {
          io.emit("roundTransition", { nextRound: 3 });
          startFinalRound(io);
        }
      }, 5000);
    });

    socket.on("submitGridAnswers", ({ userId, answers }) => {
      if (gridRoundStage !== "impossible_selection") return; // Ensure correct phase

      let player = players.find((p) => p.userId === userId);
      if (!player) return;

      player.selectedAnswers = answers;

      if (players.every((p) => p.selectedAnswers.length === 5)) {
        processGridAnswers(io, players);
      }
    });
  });
}

async function startGridRound(io) {
  gridQuestionCount = 0;
  await sendGridQuestion(io);
}

async function sendGridQuestion(io) {
  try {
    console.log("🔵 sendGridQuestion() called...");
    gridQuestion = await getGridQuestion();

    if (!gridQuestion) {
      console.error("❌ No Grid Question retrieved from DB!");
      return;
    }

    console.log(`♻️ Resetting player submissions for new Grid Question...`);
    let roundKey = `hasSubmittedGrid_${currentRound}_${gridQuestionCount + 1}`;

    players = players.map((player) => ({
      ...player,
      selectedAnswers: [],
      hasSubmittedGrid: {
        ...player.hasSubmittedGrid,
        [roundKey]: false, // Reset only for this round
      },
    }));

    // ✅ Format answers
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

    io.emit("newGridQuestion", {
      question: gridQuestion.question_part_1,
      question_part_2: gridQuestion.question,
      answers: formattedAnswers,
      round: currentRound,
    });
    console.log(gridQuestion.question_part_2, gridQuestion.question);

    gridRoundStage = "impossible_selection"; // Ensure we start in the right phase
    console.log(`✅ Grid Question ${gridQuestionCount + 1} sent!`);
  } catch (error) {
    console.error("❌ Error fetching grid question:", error);
  }
}
function processGridAnswers(io, players, userId, selectedAnswers) {
  console.log(`📩 processGridAnswers() called for Player: ${userId}`);
  let playerIndex = players.findIndex((p) => p.userId === userId);

  if (playerIndex === -1) {
    console.log(`❌ Player not found: ${userId}`);
    return;
  }

  let player = players[playerIndex];
  let roundKey = `hasSubmittedGrid_${currentRound}_${gridQuestionCount + 1}`;

  if (player.hasSubmittedGrid?.[roundKey]) {
    console.log(
      `⚠️ Player ${userId} already submitted answers for ${roundKey}.`
    );
    return;
  }

  player.selectedAnswers = selectedAnswers;
  player.hasSubmittedGrid = {
    ...player.hasSubmittedGrid,
    [roundKey]: true,
  };

  console.log(
    `✅ Player ${userId} locked in answers for ${roundKey}. Checking if all players have submitted...`
  );

  if (players.every((p) => p.hasSubmittedGrid?.[roundKey])) {
    console.log(
      `✅ All players have submitted for Grid Question ${gridQuestionCount + 1}`
    );

    let results = [];

    players.forEach((p) => {
      let scoreChange = 0;
      let correctSelections = 0;
      let incorrectSelections = 0;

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
          scoreChange += 10;
          correctSelections++;
        } else {
          incorrectSelections++;
        }
      });

      p.points += scoreChange;
      results.push({
        userId: p.userId,
        name: p.name,
        scoreChange,
        correctSelections,
        incorrectSelections,
      });
    });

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

    io.emit("updatePlayers", players);

    // 🔥 Introduce Phase 2: Show question_part_2 and prompt for the correct answer
    setTimeout(() => {
      io.emit("revealGridQuestionPart2", {
        question_part_2: gridQuestion.question,
      });

      console.log("✅ Transitioning to correct answer selection phase.");
    }, 5000); // Wait a few seconds before revealing part 2
  }
}

module.exports = { setupGridRound, startGridRound, processGridAnswers };
