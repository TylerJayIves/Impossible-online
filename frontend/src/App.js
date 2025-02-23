import React, { useState, useEffect } from "react";
import io from "socket.io-client";

const socket = io("http://localhost:5000"); // Connect to backend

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

  useEffect(() => {
    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
      const currentPlayer = playersList.find((p) => p.id === socket.id);
      setBlocked(currentPlayer?.skipped || false);
    });

    socket.on("roundResults", (playersList) => {
      setPlayers(playersList);

      const currentPlayer = playersList.find((p) => p.id === socket.id);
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
      console.log("🚀 New Question Received:", questionData);
      setQuestion(questionData);
      setGameStarted(true);
      setSelectedAnswer(null);
      setCountdown(null);
      setAnswerFeedback(null);
    });

    socket.on("countdown", ({ timeLeft }) => {
      setCountdown(timeLeft);
    });

    return () => {
      socket.off("updatePlayers");
      socket.off("roundResults");
      socket.off("newQuestion");
      socket.off("countdown");
    };
  }, [selectedAnswer, question]);

  const joinGame = () => {
    if (name.trim()) {
      socket.emit("joinGame", name);
      setJoined(true);
    }
  };

  const markReady = () => {
    socket.emit("playerReady");
    setReady(true);
  };

  const selectAnswer = (answer) => {
    if (!selectedAnswer && !blocked) {
      setSelectedAnswer(answer);
      socket.emit("submitAnswer", { playerId: socket.id, answer });
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-r from-blue-500 to-purple-600 text-white p-6">
      <h1 className="text-6xl font-bold mb-6 text-red-900">
        Impossible Online
      </h1>

      {!joined ? (
        <div className="bg-white p-6 rounded-lg shadow-lg text-black max-w-5xl">
          <input
            type="text"
            placeholder="Enter your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-2 mb-4 border-red-700 border-2 rounded-md text-lg focus:outline-none focus:ring-2"
          />
          <button
            onClick={joinGame}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg transition duration-300"
          >
            Join Game
          </button>
        </div>
      ) : !gameStarted ? (
        <div className="w-full max-w-md bg-white p-6 rounded-lg shadow-lg text-black">
          <h2 className="text-2xl font-semibold mb-4 text-center">Players:</h2>
          <ul className="space-y-3">
            {players.map((player) => (
              <li
                key={player.id}
                className={`flex items-center justify-between p-2 rounded-xl text-2xl font-semibold shadow-md ${
                  player.ready
                    ? "bg-green-500 text-white"
                    : "bg-gray-300 text-black"
                } transition duration-300 m-4 bg-blue-200 border-2 border-black`}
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
              className="w-full mt-2 bg-green-600 hover:bg-green-700 text-white text-center font-bold py-2 px-4 rounded-2xl transition duration-300"
            >
              I'm Ready!
            </button>
          )}
        </div>
      ) : (
        <div className="w-full max-w-4xl bg-white p-6 rounded-lg shadow-lg text-black">
          <div className="flex justify-between">
            {/* ✅ Leaderboard */}
            <div className="w-1/3 p-4 bg-gray-100 rounded-lg shadow-md">
              <h3 className="text-xl font-bold text-center mb-3">
                🏆 Leaderboard
              </h3>
              <ul className="space-y-2">
                {players
                  .sort((a, b) => b.points - a.points)
                  .map((player, index) => (
                    <li
                      key={player.id}
                      className={`flex justify-between p-2 rounded-md font-semibold ${
                        index === 0 ? "bg-yellow-300 text-black" : "bg-gray-200"
                      }`}
                    >
                      <span>{player.name}</span>
                      <span>{player.points} pts</span>
                    </li>
                  ))}
              </ul>
            </div>

            {/* ✅ Game Section */}
            <div className="w-2/3 p-4">
              {countdown !== null ? (
                <h2 className="text-2xl font-bold mb-6 text-center text-red-600">
                  ⏳ Next question in: {countdown} seconds...
                </h2>
              ) : blocked ? (
                <p className="text-center text-red-600 font-bold text-xl">
                  🚫 You are blocked from answering this round!
                </p>
              ) : (
                <>
                  <h2 className="text-2xl font-bold mb-6 text-center">
                    {question?.question_text}
                  </h2>
                  <div className="space-y-3">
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
                            className={`w-full text-lg font-semibold py-3 px-6 rounded-lg transition duration-300 text-center
                              ${
                                selectedAnswer === answer
                                  ? "bg-blue-500 text-white border-2 border-blue-700"
                                  : "bg-gray-200 hover:bg-gray-300 text-black"
                              }`}
                          >
                            {answer}
                          </button>
                        ))}
                  </div>
                </>
              )}
              {selectedAnswer && (
                <p className="text-center mt-4 text-lg font-semibold">
                  {answerFeedback}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
