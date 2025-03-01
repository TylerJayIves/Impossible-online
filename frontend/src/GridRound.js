import React, { useState, useEffect } from "react";
import io from "socket.io-client";

const socket = io("http://localhost:5000");

function GridRound() {
  const [question, setQuestion] = useState(""); // Store the question text
  const [answers, setAnswers] = useState([]); // Store shuffled answers
  const [selectedAnswers, setSelectedAnswers] = useState([]);
  const [round, setRound] = useState(2);
  const [players, setPlayers] = useState([]);
  const [results, setResults] = useState(null);

  useEffect(() => {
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
      setSelectedAnswers([]);
      setResults(null);
    });

    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
    });

    socket.on(
      "gridRoundResults",
      ({ playerId, scoreChange, correctSelections, incorrectSelections }) => {
        if (socket.id === playerId) {
          setResults({ scoreChange, correctSelections, incorrectSelections });
        }
      }
    );

    return () => {
      socket.off("newGridQuestion");
      socket.off("updatePlayers");
      socket.off("gridRoundResults");
    };
  }, []);

  const selectAnswer = (answer) => {
    if (selectedAnswers.length < 5 && !selectedAnswers.includes(answer)) {
      setSelectedAnswers([...selectedAnswers, answer]);
      socket.emit("selectGridAnswer", { playerId: socket.id, answer });
      console.log(`✅ Selected Answer: ${answer}`);
    }
  };

  const submitAnswers = () => {
    socket.emit("submitGridAnswers", socket.id);
    console.log("📤 Submitted Selected Answers:", selectedAnswers);
  };

  return (
    <div className="flex flex-col items-center p-6">
      <h2 className="text-3xl font-bold mb-4">Round {round}: The Grid</h2>
      <p className="text-lg font-semibold">
        {question || "❌ No question received!"}
      </p>{" "}
      {/* ✅ Show question text */}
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
              disabled={selectedAnswers.length >= 5}
            >
              {answer}
            </button>
          ))
        ) : (
          <p className="text-red-500 font-bold">❌ No answers available!</p>
        )}
      </div>
      <button
        className="mt-4 bg-blue-600 text-white p-2 rounded-lg"
        onClick={submitAnswers}
        disabled={selectedAnswers.length !== 5}
      >
        Submit Answers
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
