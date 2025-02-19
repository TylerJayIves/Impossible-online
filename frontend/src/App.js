import React, { useState, useEffect } from "react";
import io from "socket.io-client";
import "./output.css"; // ✅ Import the compiled Tailwind CSS

const socket = io("http://localhost:5000"); // Connect to backend

function App() {
  const [name, setName] = useState("");
  const [players, setPlayers] = useState([]);
  const [joined, setJoined] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    socket.on("updatePlayers", (playersList) => {
      setPlayers(playersList);
    });

    socket.on("gameStart", () => {
      alert("🚀 Game is starting!");
    });

    return () => {
      socket.off("updatePlayers");
      socket.off("gameStart");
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

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-r from-blue-500 to-purple-600 text-white">
      <h1 className="text-4xl font-bold mb-6">Impossible Online Lobby</h1>

      {!joined ? (
        <div className="bg-white p-6 rounded-lg shadow-lg text-black">
          <input
            type="text"
            placeholder="Enter your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-2 mb-4 border rounded-md text-lg"
          />
          <button
            onClick={joinGame}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg transition duration-300"
          >
            Join Game
          </button>
        </div>
      ) : (
        <div className="w-full max-w-md bg-white p-6 rounded-lg shadow-lg text-black">
          <h2 className="text-xl font-semibold mb-4">Players:</h2>
          <ul className="space-y-2">
            {players.map((player) => (
              <li
                key={player.id}
                className={`p-2 rounded-md ${
                  player.ready ? "bg-green-300" : "bg-gray-200"
                }`}
              >
                {player.name} {player.ready ? "✅ Ready" : ""}
              </li>
            ))}
          </ul>
          {!ready && (
            <button
              onClick={markReady}
              className="w-full mt-4 bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg transition duration-300"
            >
              I'm Ready!
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
