import React, { useState, useEffect } from "react";
import io from "socket.io-client";

const socket = io("http://localhost:5000");

function GridRound({ userId }) {
  const [question, setQuestion] = useState("");
  const [questionPart2, setQuestionPart2] = useState("");
  const [answers, setAnswers] = useState([]);
  const [selectedAnswers, setSelectedAnswers] = useState([]);
  const [selectedCorrectAnswer, setSelectedCorrectAnswer] = useState(null);
  const [round, setRound] = useState(2);
  const [players, setPlayers] = useState([]);
  const [results, setResults] = useState(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isSelectingCorrectAnswer, setIsSelectingCorrectAnswer] =
    useState(false);
  const [showResults, setShowResults] = useState(false);

  useEffect(() => {
    socket.on("newGridQuestion", (data) => {
      setQuestion(data.question);
      setQuestionPart2(""); // Reset part 2 until revealed
      setAnswers(data.answers);
      setRound(data.round);
      setSelectedAnswers([]);
      setSelectedCorrectAnswer(null);
      setHasSubmitted(false);
      setIsSelectingCorrectAnswer(false);
      setResults([]);
      setShowResults(false);
    });

    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
    });

    socket.on("gridRoundResults", (data) => {
      setResults(data.results);
      setPlayers(data.players);
      setShowResults(true);
    });

    socket.on("revealGridQuestionPart2", (data) => {
      setQuestionPart2(data.question_part_2);
      setIsSelectingCorrectAnswer(true);
    });

    return () => {
      socket.off("newGridQuestion");
      socket.off("updatePlayers");
      socket.off("gridRoundResults");
      socket.off("revealGridQuestionPart2");
    };
  }, [userId]);

  const selectAnswer = (answer) => {
    if (isSelectingCorrectAnswer) {
      setSelectedCorrectAnswer(answer);
    } else if (
      selectedAnswers.length < 5 &&
      !selectedAnswers.includes(answer)
    ) {
      setSelectedAnswers([...selectedAnswers, answer]);
    }
  };

  const submitAnswers = () => {
    if (!userId) {
      console.error("❌ Cannot submit answers: userId is undefined.");
      return;
    }

    if (!isSelectingCorrectAnswer) {
      if (selectedAnswers.length !== 5) {
        alert(
          "⚠️ You must select exactly 5 impossible answers before submitting!"
        );
        return;
      }
      setHasSubmitted(true);
      socket.emit("submitGridAnswers", { userId, answers: selectedAnswers });
    } else {
      if (!selectedCorrectAnswer) {
        alert("⚠️ You must select 1 correct answer!");
        return;
      }
      socket.emit("submitCorrectAnswer", {
        userId,
        answer: selectedCorrectAnswer,
      });
    }
  };

  return (
    <div className="flex flex-col items-center p-2">
      <h2 className="text-5xl font-bold mb-4 text-black animate-pulse drop-shadow-lg">
        🎯 Round {round}: The Grid
      </h2>

      <p className="text-xl font-semibold text-white bg-gray-800 px-6 py-3 rounded-lg shadow-lg">
        {!isSelectingCorrectAnswer ? question : questionPart2}
      </p>

      <p className="text-4xl text-black font-bold mt-3">
        {!isSelectingCorrectAnswer
          ? "Select 5 Impossible Answers"
          : "Select the 1 Correct Answer"}
      </p>

      <div className="grid grid-cols-3 gap-6 mt-6">
        {answers.map((answer, index) => (
          <button
            key={index}
            className={`transition duration-300 ease-in-out p-4 border-4 font-extrabold text-xl rounded-xl shadow-md transform ${
              isSelectingCorrectAnswer
                ? selectedCorrectAnswer === answer
                  ? "bg-blue-600 text-white border-blue-300 scale-105"
                  : "bg-gray-800 text-yellow-300 border-gray-600 hover:bg-blue-400 hover:text-black hover:scale-110"
                : selectedAnswers.includes(answer)
                ? "bg-red-600 text-white border-red-300 scale-105 animate-pulse"
                : "bg-gray-800 text-yellow-300 border-gray-600 hover:bg-yellow-400 hover:text-black"
            }`}
            onClick={() => selectAnswer(answer)}
            disabled={isSelectingCorrectAnswer && selectedCorrectAnswer}
          >
            {answer}
          </button>
        ))}
      </div>

      <button
        className={`mt-6 px-6 py-3 text-xl font-bold rounded-xl transform transition duration-300 ease-in-out ${
          (!isSelectingCorrectAnswer && selectedAnswers.length === 5) ||
          (isSelectingCorrectAnswer && selectedCorrectAnswer)
            ? "bg-green-500 text-white hover:bg-green-700 hover:scale-105"
            : "bg-gray-500 text-black cursor-not-allowed"
        }`}
        onClick={submitAnswers}
        disabled={
          (!isSelectingCorrectAnswer && selectedAnswers.length !== 5) ||
          (isSelectingCorrectAnswer && !selectedCorrectAnswer)
        }
      >
        {hasSubmitted ? "✅ Answers Locked In!" : "🚀 Submit"}
      </button>
    </div>
  );
}

export default GridRound;
