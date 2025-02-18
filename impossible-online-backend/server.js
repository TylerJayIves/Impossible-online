const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
require("dotenv").config();
const path = require("path");
const pool = require("./db");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

let players = [];

const PORT = process.env.PORT || 5000;

app.get("/test-db", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({ success: true, time: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use(cors());
app.use(express.json());

io.on("connection", (socket) => {
  console.log(`Player is connected. ID = ${socket.id}`);

  players.push({
    id: socket.id,
    name: `Player_${players.length + 1}`,
    ready: false,
  });

  io.emit("updatePlayers", players);

  socket.on("playerReady", () => {
    players = players.map((player) =>
      player.id === socket.id ? { ...player, ready: true } : player
    );

    io.emit("updatePlayers", players);

    if (players.length > 1 && players.every((player) => player.ready)) {
      io.emit("gameStart");
      console.log("All players ready! Game starting...");
    }
  });

  socket.on("disconnect", () => {
    console.log(`Player Disconnected - ID: ${socket.id}`);

    players = players.filter((player) => player.id !== socket.id);

    io.emit("updatePlayers", players);

    console.log(players);
  });
});

// ✅ Serve React frontend (Add this BELOW all routes but BEFORE server.listen)
app.use(express.static(path.join(__dirname, "../frontend/build")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/build", "index.html"));
});

server.listen(PORT, () => console.log(`Server is running on PORT: ${PORT}`));
