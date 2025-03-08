import React, { useState, useEffect } from "react";
import io from "socket.io-client";

const socket = io("http://localhost:5000");

function GridRound({ userId }) {
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState([]);
  const [selectedAnswers, setSelectedAnswers] = useState([]);
  const [round, setRound] = useState(2);
  const [players, setPlayers] = useState([]);
  const [results, setResults] = useState(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [showResults, setShowResults] = useState(false); // ✅ Show results screen

  useEffect(() => {
    socket.on("newGridQuestion", (data) => {
      console.log("🟢 Received new grid question:", data);

      setQuestion(data.question);
      setAnswers(data.answers);
      setRound(data.round);

      // ✅ Reset selected answers to prevent auto-resubmission
      setSelectedAnswers([]);
      setHasSubmitted(false);

      setResults([]);
      setShowResults(false);
    });

    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
    });

    socket.on("gridRoundResults", (data) => {
      setResults(data.results);
      setPlayers(data.players);
      console.log("Data Object =", data);
      setShowResults(true);
    });

    // ✅ Cleanup function
    return () => {
      socket.off("newGridQuestion");
      socket.off("updatePlayers");
      socket.off("gridRoundResults");
    };
  }, [userId]); // ✅ Correctly closing `useEffect`

  const selectAnswer = (answer) => {
    if (selectedAnswers.length < 5 && !selectedAnswers.includes(answer)) {
      setSelectedAnswers([...selectedAnswers, answer]);
      socket.emit("selectGridAnswer", { playerId: userId, answer });
    }
  };

  const submitAnswers = () => {
    console.log("🚀 Attempting to submit answers:", selectedAnswers);

    if (!userId) {
      console.error("❌ Cannot submit answers: userId is undefined.");
      return;
    }

    if (selectedAnswers.length !== 5) {
      alert("⚠️ You must select exactly 5 answers before submitting!");
      return;
    }

    if (hasSubmitted) {
      alert("⚠️ You have already submitted your answers!");
      return;
    }

    setHasSubmitted(true);
    socket.emit("submitGridAnswers", { userId, answers: selectedAnswers });
  };

  return (
    <div className="flex flex-col items-center p-6">
      {/* 🎇 Game Show Style Title */}
      <h2 className="text-5xl font-bold mb-4 text-black animate-pulse drop-shadow-lg">
        🎯 Round {round}: The Grid
      </h2>
      <p className="text-xl font-semibold text-white bg-gray-800 px-6 py-3 rounded-lg shadow-lg">
        {question || "❌ No question received!"}
      </p>
      <p className="text-4xl text-black font-bold mt-3">
        Select{" "}
        <span className="font-bold text-red-500 text-3xl">
          5 Impossible Answers
        </span>
        :
      </p>

      {/* 🎯 Grid Answer Section */}
      <div className="grid grid-cols-3 gap-6 mt-6">
        {answers.length > 0 ? (
          answers.map((answer, index) => (
            <button
              key={index}
              className={`transition duration-300 ease-in-out p-4 border-4 font-extrabold text-xl rounded-xl shadow-md transform ${
                selectedAnswers.includes(answer)
                  ? "bg-red-600 text-white border-red-300 scale-105 animate-pulse shadow-red-500"
                  : "bg-gray-800 text-yellow-300 border-gray-600 hover:bg-yellow-400 hover:text-black hover:scale-110 hover:shadow-lg"
              }`}
              onClick={() => selectAnswer(answer)}
              disabled={selectedAnswers.length >= 5 || hasSubmitted}
            >
              {answer}
            </button>
          ))
        ) : (
          <p className="text-red-500 font-bold text-xl">
            ❌ No answers available!
          </p>
        )}
      </div>

      {showResults && results.length > 0 && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex flex-col items-center justify-center p-8 z-50 animate-fadeIn">
          <div className="bg-gray-900 border-8 border-yellow-500 p-6 rounded-xl text-center shadow-2xl">
            <h2 className="text-4xl font-bold text-yellow-300 mb-4">
              🎇 Grid Round Results 🎇
            </h2>
            {results.map((res, index) => (
              <div key={index} className="mb-4">
                <p className="text-2xl text-white">
                  {players.find((p) => p.userId === res.userId)?.name ||
                    "Player"}
                  :
                </p>
                <p className="text-green-400 text-xl">
                  {res.correctSelections} ✅ | {res.incorrectSelections} ❌
                </p>
                <p className="text-yellow-300 font-bold text-xl">
                  Score Change: {res.scoreChange} Points
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* 🚀 Submit Button */}
      <button
        className={`mt-6 px-6 py-3 text-xl font-bold rounded-xl transform transition duration-300 ease-in-out ${
          selectedAnswers.length === 5 && !hasSubmitted
            ? "bg-green-500 text-white hover:bg-green-700 hover:scale-105 shadow-lg shadow-green-500"
            : "bg-gray-500 text-black cursor-not-allowed"
        }`}
        onClick={submitAnswers}
        disabled={selectedAnswers.length !== 5 || hasSubmitted}
      >
        {hasSubmitted ? "✅ Answers Locked In!" : "🚀 Submit Answers"}
      </button>

      {/* 🎆 Grid Round Results Screen (Shows after scores are calculated) */}
      {showResults && results !== null && (
        <div className="fixed inset-0 bg-black bg-opacity-80 flex flex-col items-center justify-center p-8 z-50 animate-fadeIn">
          <div className="bg-gray-900 border-8 border-yellow-500 p-6 rounded-xl text-center shadow-2xl">
            <h2 className="text-4xl font-bold text-yellow-300 mb-4">
              🎇 Grid Round Results 🎇
            </h2>
            <p className="text-2xl text-white">
              Correct Selections:{" "}
              <span className="text-green-400 font-bold">
                {results.correctSelections}
              </span>{" "}
              ✅
            </p>
            <p className="text-2xl text-white">
              Incorrect Selections:{" "}
              <span className="text-red-400 font-bold">
                {results.incorrectSelections}
              </span>{" "}
              ❌
            </p>
            <p className="text-2xl text-yellow-300 font-bold mt-4">
              Score Change: {results.scoreChange} Points
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default GridRound;
