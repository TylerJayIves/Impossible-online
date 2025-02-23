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

  useEffect(() => {
    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
    });

    // ✅ FIX: Listen for "newQuestion" instead of "gameStart"
    socket.on("newQuestion", (questionData) => {
      console.log("🚀 New Question Received:", questionData);
      setQuestion(questionData);
      setGameStarted(true);
      setSelectedAnswer(null); // Reset previous selection
    });

    return () => {
      socket.off("updatePlayers");
      socket.off("newQuestion");
    };
  }, []);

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

  // ✅ Handle answer selection
  const selectAnswer = (answer) => {
    if (!selectedAnswer) {
      setSelectedAnswer(answer);
      console.log(`📌 Player selected: ${answer}`);

      // ✅ Send answer to the backend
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
                className={`flex items-center justify-center p-2 rounded-xl text-2xl font-semibold shadow-md ${
                  player.ready
                    ? "bg-green-500 text-white"
                    : "bg-gray-300 text-black"
                } transition duration-300 m-4 bg-blue-200 border-2 border-black`}
              >
                {player.name} {player.ready ? "✅" : ""}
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
        // ✅ Game Screen: Show Question and Answers
        <div className="w-full max-w-lg bg-white p-6 rounded-lg shadow-lg text-black">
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
                .sort(() => Math.random() - 0.5) // Shuffle answers
                .map((answer, index) => (
                  <button
                    key={index}
                    onClick={() => selectAnswer(answer)}
                    disabled={selectedAnswer !== null} // Disable once selected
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

          {/* ✅ Show confirmation if an answer was selected */}
          {selectedAnswer && (
            <p className="text-center mt-4 text-lg font-semibold">
              ✅ You selected:{" "}
              <span className="text-blue-600">{selectedAnswer}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
