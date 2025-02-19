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
  console.log(`🔵 Player connected. ID = ${socket.id}`);

  // ✅ Handle player joining with an entered name
  socket.on("joinGame", (name) => {
    if (!name.trim()) return; // Prevent empty names

    const newPlayer = { id: socket.id, name, ready: false };
    players.push(newPlayer);
    io.emit("updatePlayers", players);

    console.log(`🟢 Player joined: ${name} (ID: ${socket.id})`);
    console.log("📋 Current Players List:", JSON.stringify(players, null, 2));
  });

  // ✅ Handle player ready-up
  socket.on("playerReady", () => {
    players = players.map((player) =>
      player.id === socket.id ? { ...player, ready: true } : player
    );

    io.emit("updatePlayers", players);

    console.log(`✅ Player Ready: ${socket.id}`);
    console.log("📋 Updated Players List:", JSON.stringify(players, null, 2));

    if (players.length > 1 && players.every((player) => player.ready)) {
      io.emit("gameStart");
      console.log("🚀 All players ready! Game starting...");
    }
  });

  // ✅ Handle player disconnecting
  socket.on("disconnect", () => {
    console.log(`🔴 Player Disconnected - ID: ${socket.id}`);

    players = players.filter((player) => player.id !== socket.id);
    io.emit("updatePlayers", players);

    console.log(
      "📋 Updated Players List After Disconnect:",
      JSON.stringify(players, null, 2)
    );
  });
});

// ✅ Serve React frontend
app.use(express.static(path.join(__dirname, "../frontend/build")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/build", "index.html"));
});

server.listen(PORT, () => console.log(`🚀 Server is running on PORT: ${PORT}`));
