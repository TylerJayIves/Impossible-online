const { getGridQuestion } = require("./db");

let players = [];
let gridQuestion = null;
let currentRound = 2;
let gridQuestionCount = 0;

const GRID_QUESTION_LIMIT = 80;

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
      if (playerIndex === -1) return;

      let roundKey = `hasSubmittedGrid_${currentRound}_${
        gridQuestionCount + 1
      }`;

      // ✅ Prevent duplicate submissions
      if (players[playerIndex].hasSubmittedGrid?.[roundKey]) {
        console.log(
          `⚠️ Player ${playerId} attempted to submit again for ${roundKey}. Ignoring.`
        );
        return;
      }

      // ✅ Ensure answers are valid
      if (!answers || answers.length !== 5) {
        console.log(
          `⚠️ Invalid submission detected from ${playerId}. Ignoring.`
        );
        return;
      }

      console.log(
        `✅ Processing valid submission from Player ${playerId} for ${roundKey}`
      );

      players[playerIndex].selectedAnswers = answers;
      players[playerIndex].hasSubmittedGrid = {
        ...players[playerIndex].hasSubmittedGrid,
        [roundKey]: true, // ✅ Set dynamic round flag
      };

      io.emit("updatePlayers", players);
      processGridAnswers(io, players, playerId, answers);
    });
  }); // <-- ✅ Closing brace was missing here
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

    // ✅ Emit the new question
    io.emit("newGridQuestion", {
      question: gridQuestion.question_part_1,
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
      ].filter(Boolean),
      round: currentRound,
    });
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

    setTimeout(() => {
      gridQuestionCount++;
      if (gridQuestionCount < GRID_QUESTION_LIMIT) {
        io.emit("roundTransition", { nextRound: 2 });
        sendGridQuestion(io);
      } else {
        io.emit("roundTransition", { nextRound: 3 });
        startFinalRound(io);
      }
    }, 5000);
  }
}

module.exports = { setupGridRound, startGridRound, processGridAnswers };
