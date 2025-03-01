import React, { useState, useEffect } from "react";
import io from "socket.io-client";

const socket = io("http://localhost:5000");

function GridRound({ userId }) {
  // ✅ Accept userId as a prop
  const [question, setQuestion] = useState(""); // Store the question text
  const [answers, setAnswers] = useState([]); // Store shuffled answers
  const [selectedAnswers, setSelectedAnswers] = useState([]);
  const [round, setRound] = useState(2);
  const [players, setPlayers] = useState([]);
  const [results, setResults] = useState(null);
  const [hasSubmitted, setHasSubmitted] = useState(false); // ✅ Track submission state

  useEffect(() => {
    // 🎯 Listen for new Grid Question
    socket.on("newGridQuestion", (data) => {
      console.log("📥 Received Grid Question Event:", data);
      if (
        !data ||
        !data.question ||
        !data.answers ||
        data.answers.length === 0
      ) {
        console.error("❌ Invalid Grid Question Data Received:", data);
        return;
      }

      setQuestion(data.question);
      setAnswers(data.answers);
      setRound(data.round);
      setSelectedAnswers([]); // Reset previous selections
      setResults(null);
      setHasSubmitted(false); // ✅ Reset submission state when a new question arrives
    });

    // 🎯 Listen for updated players list
    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
    });

    // 🎯 Listen for Grid Round results (score changes)
    socket.on(
      "gridRoundResults",
      ({ playerId, scoreChange, correctSelections, incorrectSelections }) => {
        if (userId === playerId) {
          setResults({ scoreChange, correctSelections, incorrectSelections });
        }
      }
    );

    return () => {
      socket.off("newGridQuestion");
      socket.off("updatePlayers");
      socket.off("gridRoundResults");
    };
  }, [userId]); // ✅ Dependency ensures it updates if `userId` changes

  const selectAnswer = (answer) => {
    if (selectedAnswers.length < 5 && !selectedAnswers.includes(answer)) {
      setSelectedAnswers([...selectedAnswers, answer]);
      socket.emit("selectGridAnswer", { playerId: userId, answer }); // ✅ Use userId
      console.log(`✅ Selected Answer: ${answer}`);
    }
  };

  const submitAnswers = () => {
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

    setHasSubmitted(true); // ✅ Prevent duplicate submissions

    console.log("📤 Submitting Selected Answers:", selectedAnswers);
    socket.emit("submitGridAnswers", { userId, answers: selectedAnswers }); // ✅ Send userId
  };

  return (
    <div className="flex flex-col items-center p-6">
      <h2 className="text-3xl font-bold mb-4 text-blue-700">
        Round {round}: The Grid
      </h2>
      <p className="text-lg font-semibold">
        {question || "❌ No question received!"}
      </p>
      <p>Select 5 Impossible Answers:</p>

      <div className="grid grid-cols-3 gap-4 mt-4">
        {answers.length > 0 ? (
          answers.map((answer, index) => (
            <button
              key={index}
              className={`p-3 border rounded-lg text-lg font-bold ${
                selectedAnswers.includes(answer)
                  ? "bg-red-500 text-white"
                  : "bg-gray-300"
              }`}
              onClick={() => selectAnswer(answer)}
              disabled={selectedAnswers.length >= 5 || hasSubmitted} // ✅ Disable selection after submission
            >
              {answer}
            </button>
          ))
        ) : (
          <p className="text-red-500 font-bold">❌ No answers available!</p>
        )}
      </div>

      <button
        className={`mt-4 p-2 rounded-lg font-bold ${
          selectedAnswers.length === 5 && !hasSubmitted
            ? "bg-green-600 text-white"
            : "bg-gray-400 text-black cursor-not-allowed"
        }`}
        onClick={submitAnswers}
        disabled={selectedAnswers.length !== 5 || hasSubmitted} // ✅ Disable after submission
      >
        {hasSubmitted ? "Submitted ✅" : "Submit Answers"}
      </button>

      {results !== null && (
        <p className="mt-4 text-lg font-bold">
          {results.correctSelections} ✅ | {results.incorrectSelections} ❌ |
          Score: {results.scoreChange}
        </p>
      )}
    </div>
  );
}

export default GridRound;
