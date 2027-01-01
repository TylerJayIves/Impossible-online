const { Room } = require("./Room");

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I/O to avoid confusion
const IDLE_ROOM_MS = 10 * 60 * 1000;

class RoomRegistry {
  constructor({ io, bank, flagStore = null, timingScale = 1 }) {
    this.io = io;
    this.flagStore = flagStore;
    this.bank = bank;
    this.timingScale = timingScale;
    this.rooms = new Map();
    this.sweeper = setInterval(() => this.sweep(), 60 * 1000);
    this.sweeper.unref?.();
  }

  newCode() {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = "";
      for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new Error("No free room codes");
  }

  create() {
    const code = this.newCode();
    const room = new Room({
      code,
      bank: this.bank,
      timingScale: this.timingScale,
      onChange: (r) => this.broadcast(r),
      onFlag: (flag) => this.flagStore?.save(flag),
    });
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    return this.rooms.get(String(code || "").toUpperCase().trim());
  }

  /** Sends every connected player their own personalised snapshot, and any stream views the public one. */
  broadcast(room) {
    if (!this.io) return;
    for (const p of room.players.values()) {
      if (p.socketId) this.io.to(p.socketId).emit("state", room.viewFor(p.token));
    }
    const streamChannel = RoomRegistry.streamChannel(room.code);
    if (this.io.sockets.adapter.rooms.get(streamChannel)?.size) this.io.to(streamChannel).emit("state", room.viewForStream());
  }

  static streamChannel(code) {
    return `stream:${code}`;
  }

  sweep() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      const anyoneHere = room.connectedHumans().length > 0;
      if (!anyoneHere && now - room.lastActivity > IDLE_ROOM_MS) {
        room.destroy();
        this.rooms.delete(code);
      } else if (room.players.size === 0) {
        room.destroy();
        this.rooms.delete(code);
      }
    }
  }

  stats() {
    let players = 0;
    for (const r of this.rooms.values()) players += r.connectedHumans().length;
    return { rooms: this.rooms.size, players };
  }
}

module.exports = { RoomRegistry };
