const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
require("dotenv").config();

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

  players.push({ id: socket.id, name: `Player_${players.length + 1}` });

  io.emit("updatePlayers", players);

  socket.on("disconnect", () => {
    console.log(`Player Disconnected - ID: ${socket.id}`);

    players = players.filter((player) => player.id !== socket.id);

    io.emit("updatePlayers", players);

    console.log(players);
  });
});

server.listen(PORT, () => console.log(`Server is running on PORT: ${PORT}`));
