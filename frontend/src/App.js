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
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-r from-green-300 to-red-300 text-white p-6">
      {!joined ? (
        <div className="p-6 rounded-lg shadow-lg text-black w-1/3 bg-white border-8 border-red-900">
          <div className="rounded-lg m-2">
            <h1 className="text-4xl font-bold mb-6 text-red-900 drop-shadow-2xl text-center ">
              Impossible Online
            </h1>
          </div>
          <input
            type="text"
            placeholder="Enter your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-2 mb-4 border-red-700 border-2 rounded-md text-2xl focus:outline-none focus:ring-2 text-center"
          />
          <button
            onClick={joinGame}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-2xl py-2 px-4 rounded-lg transition duration-300"
          >
            Join Game
          </button>
        </div>
      ) : !gameStarted ? (
        <div className="w-full max-w-md bg-white p-6 rounded-lg shadow-lg text-black border-red-900 border-8">
          <h2 className="text-5xl font-bold mb-4 text-center text-blue-800">
            Players
          </h2>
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
        <div className="w-full max-w-6xl bg-white p-2 rounded-lg shadow-lg text-black border-red-900 border-8">
          <div className="flex justify-between">
            {/* ✅ Leaderboard */}
            <div className="w-1/3 p-4 bg-gray-100 rounded-lg shadow-md text-black border-2 border-black m-4">
              <p className="text-2xl font-bold text-center mb-3">
                🏆 Leaderboard
              </p>
              <ul className="space-y-2">
                {players
                  .sort((a, b) => b.points - a.points)
                  .map((player, index) => (
                    <li
                      key={player.id}
                      className={`flex justify-between p-2 rounded-md border-2 text-xl border-black font-bold ${
                        index === 0 ? "bg-orange-500 text-black" : "bg-gray-200"
                      }`}
                    >
                      <span>{player.name}</span>
                      <span>{player.points} pts</span>
                    </li>
                  ))}
              </ul>
            </div>

            {/* ✅ Game Section */}
            <div className="w-2/3 p-4 border-2 border-red-500 m-4">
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
                  <div className="space-y-3 p-2">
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
                            className={`w-full text-lg font-bold py-3 px-6 rounded-lg transition duration-300 text-center bg-blue-800 text-white
                              `}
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
