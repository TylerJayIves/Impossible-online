import React, { useState, useEffect } from "react";
import io from "socket.io-client";
import GridRound from "./GridRound";
const socket = io("http://localhost:5000");

function App() {
  const [name, setName] = useState("");
  const [players, setPlayers] = useState([]);
  const [joined, setJoined] = useState(false);
  const [ready, setReady] = useState(false);
  const [gameStarted, setGameStarted] = useState(false);
  const [question, setQuestion] = useState(null);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [countdown, setCountdown] = useState(null);
  const [blocked, setBlocked] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState(null);
  const [round, setRound] = useState(1);
  const [questionNumber, setQuestionNumber] = useState(0);
  const [userId, setUserId] = useState(null); // ✅ Store userId
  useEffect(() => {
    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
      const currentPlayer = playersList.find((p) => p.userId === userId);
      setBlocked(currentPlayer?.skipped || false);
    });

    socket.on("roundResults", (playersList) => {
      setPlayers(playersList);

      const currentPlayer = playersList.find((p) => p.userId === userId);
      if (currentPlayer && selectedAnswer) {
        if (currentPlayer.skipped) {
          setAnswerFeedback(
            "❌ You picked an IMPOSSIBLE answer! -10 Points and blocked from the next question!"
          );
        } else if (question?.correct_answer === selectedAnswer) {
          setAnswerFeedback("✅ Correct! +10 Points");
        } else {
          setAnswerFeedback("⚠ Wrong Answer! No Points");
        }
      }
    });

    socket.on("newQuestion", (questionData) => {
      setQuestion(questionData);
      setGameStarted(true);
      setSelectedAnswer(null);
      setCountdown(null);
      setAnswerFeedback(null);

      const currentPlayer = players.find((p) => p.userId === userId);
      if (currentPlayer) {
        setBlocked(currentPlayer.skipped || false);
      }
    });

    socket.on("countdown", ({ timeLeft }) => {
      setCountdown(timeLeft);
    });

    socket.on("questionCount", ({ count, round }) => {
      setQuestionNumber(count);
      setRound(round);
    });

    socket.on("roundTransition", ({ nextRound }) => {
      setRound(nextRound);
      setQuestionNumber(0);
    });

    // ✅ Cleanup function to prevent memory leaks
    return () => {
      socket.off("updatePlayers");
      socket.off("roundResults");
      socket.off("newQuestion");
      socket.off("countdown");
      socket.off("questionCount");
      socket.off("roundTransition");
    };
  }, [userId, selectedAnswer, question, players]); // ✅ Ensure correct dependencies

  const joinGame = () => {
    if (name.trim()) {
      const generatedUserId = Math.random().toString(36).substr(2, 9); // ✅ Generate userId
      setUserId(generatedUserId); // ✅ Store in state
      socket.emit("joinGame", { name, userId: generatedUserId }); // ✅ Send userId to backend
      setJoined(true);
    }
  };

  const markReady = () => {
    socket.emit("playerReady", { userId }); // ✅ Send userId instead of socketId
    setReady(true);
  };

  const selectAnswer = (answer) => {
    if (!selectedAnswer && !blocked) {
      setSelectedAnswer(answer);
      socket.emit("submitAnswer", { playerId: userId, answer }); // ✅ Send userId instead of socketId
    }
  };

  const resetServer = () => {
    if (window.confirm("Are you sure you want to reset the game?")) {
      socket.emit("resetServer");
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen text-white p-6">
      <h1 className="text-8xl font-extrabold mb-6 text-yellow-300 text-center animate-pulse drop-shadow-[0_0_20px_rgba(255,255,0,0.7)]">
        🎇 Impossible Online 🎇
      </h1>
      <button
        onClick={resetServer}
        className="absolute top-4 right-4 bg-red-600 hover:bg-red-700 text-white font-bold text-xl py-2 px-4 rounded-lg transition transform hover:scale-105 shadow-md"
      >
        🔄 Reset Server
      </button>
      {!joined ? (
        <div className="p-6 rounded-xl shadow-xl text-black w-1/3 bg-gray-100 border-8 border-yellow-500 animate-fadeIn">
          <input
            type="text"
            placeholder="Enter your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-3 mb-4 border-4 border-gray-700 rounded-xl text-xl text-center focus:ring-4 focus:ring-yellow-500"
          />
          <button
            onClick={joinGame}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-2xl py-3 px-5 rounded-xl transition transform hover:scale-105 shadow-md"
          >
            🚀 Join Game
          </button>
        </div>
      ) : !gameStarted ? (
        <div className="w-full max-w-md bg-gray-900 p-6 rounded-xl shadow-xl text-white border-8 border-yellow-500 animate-fadeIn">
          <h2 className="text-4xl font-bold mb-4 text-center text-blue-300">
            🏆 Players
          </h2>
          <ul className="space-y-3">
            {players.map((player) => (
              <li
                key={player.userId}
                className={`flex items-center justify-between p-4 rounded-lg text-xl font-semibold shadow-lg ${
                  player.ready
                    ? "bg-green-600 text-white"
                    : "bg-gray-700 text-white"
                }`}
              >
                <span>{player.name}</span>
                <span className="text-lg font-bold">{player.points} pts</span>
                {player.ready && "✅"}
              </li>
            ))}
          </ul>
          {!ready && (
            <button
              onClick={markReady}
              className="w-full mt-4 bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-5 rounded-xl transition transform hover:scale-105 shadow-md"
            >
              ✅ I'm Ready!
            </button>
          )}
        </div>
      ) : (
        <div className="w-full max-w-6xl bg-gray-900 p-6 rounded-xl shadow-xl text-white border-8 border-yellow-500">
          <div className="flex justify-between">
            <div className="w-1/3 p-4 rounded-xl shadow-md text-white bg-black border-2">
              <h3 className="text-4xl font-bold text-center mb-3 text-yellow-300">
                🏆 Leaderboard
              </h3>
              <ul className="space-y-3">
                {players
                  .sort((a, b) => b.points - a.points)
                  .map((player, index) => (
                    <li
                      key={player.userId}
                      className={`flex justify-between p-4 rounded-lg font-bold ${
                        index === 0
                          ? "bg-yellow-400 text-black"
                          : index === 1
                          ? "bg-gray-400"
                          : index === 2
                          ? "bg-orange-400"
                          : "bg-gray-700"
                      }`}
                    >
                      <span>{player.name}</span>
                      <span>{player.points} pts</span>
                    </li>
                  ))}
              </ul>
            </div>
            {round === 2 && (
              <div className="w-2/3 p-4 border-2 border-gray-700 bg-yellow-200 mx-4">
                <div className="text-center mb-4">
                  <GridRound userId={userId} />
                </div>
              </div>
            )}
            {round === 1 && (
              <div className="w-2/3 p-4 border-2 border-gray-700 bg-purple-300 mx-4">
                <div className="text-center mb-4">
                  <h2 className="text-3xl font-bold text-blue-700">
                    Round {round}: Question {questionNumber} / 15
                  </h2>
                </div>

                {countdown !== null ? (
                  <>
                    <h2 className="text-2xl font-bold mb-3 text-center text-red-600">
                      ⏳ Next question in: {countdown} seconds...
                    </h2>
                    {answerFeedback && (
                      <p className="text-xl font-semibold text-center text-white bg-gray-800 p-3 rounded-lg">
                        {answerFeedback}
                      </p>
                    )}
                  </>
                ) : blocked ? ( // ✅ Show blocked message
                  <p className="flex justify-center items-center text-center text-red-600 font-bold text-3xl h-full">
                    🚫 You are blocked from answering this round!
                  </p>
                ) : (
                  <>
                    <h2 className="text-4xl text-black font-bold mb-6 text-center">
                      {question?.question_text}
                    </h2>
                    {selectedAnswer && (
                      <p className="text-xl font-semibold text-center text-green-500 bg-gray-800 p-3 rounded-lg">
                        ✅ You selected:{" "}
                        <span className="font-bold">{selectedAnswer}</span>.
                        Waiting for other players...
                      </p>
                    )}
                    <div className="space-y-3 mt-4">
                      {question &&
                        [
                          ...question.wrong_answers,
                          question.correct_answer,
                          question.impossible_answer,
                        ]
                          .sort(() => Math.random() - 0.5)
                          .map((answer, index) => (
                            <button
                              key={index}
                              onClick={() => selectAnswer(answer)}
                              disabled={selectedAnswer !== null}
                              className={`w-full text-lg font-bold py-3 px-6 rounded-lg ${
                                selectedAnswer === answer
                                  ? "bg-green-700"
                                  : "bg-blue-700 hover:bg-blue-800"
                              } text-white transition duration-300`}
                            >
                              {answer}
                            </button>
                          ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
