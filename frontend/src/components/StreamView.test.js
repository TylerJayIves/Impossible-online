import React from "react";
import { act, render, screen } from "@testing-library/react";
import StreamView from "./StreamView";

// A fake connection: records what the stream view sends, and lets the test
// deliver the snapshots the server would.
jest.mock("../lib/socket", () => {
  const handlers = {};
  return {
    session: { muted: () => true, tutorialSeen: () => true, setTutorialSeen: () => {} },
    socket: {
      connected: true,
      handlers,
      sent: [],
      reply: { ok: true },
      on(event, fn) {
        handlers[event] = fn;
      },
      off(event) {
        delete handlers[event];
      },
      emit(event, payload, ack) {
        this.sent.push({ event, payload });
        if (ack) ack(this.reply);
      },
    },
  };
});
const fake = require("../lib/socket").socket;

// Real game rooms from the server code, so the snapshots are exactly what the server sends.
const { Room } = require("../../../impossible-online-backend/game/Room");
const { QuestionBank } = require("../../../impossible-online-backend/game/questionBank");
const bank = new QuestionBank();

let room;
const HOST = "host-token-123";
const GUEST = "guest-token-456";

function newRoom() {
  room = new Room({ code: "TEST", bank, timingScale: 0.01 });
  room.join({ token: HOST, name: "Christopher", socketId: "s1" });
  room.join({ token: GUEST, name: "Alexandria", socketId: "s2" });
  return room;
}
const skipTo = (phase) => {
  for (let i = 0; i < 100 && room.phase !== phase; i++) room.skip(HOST);
  expect(room.phase).toBe(phase);
};
const deliver = (snapshot) => act(() => fake.handlers.state(snapshot));
const renderStream = () => render(<StreamView code="TEST" streamKey={room.streamKey} />);

beforeEach(() => {
  fake.sent = [];
  fake.reply = { ok: true };
  newRoom();
});
afterEach(() => room.destroy());

/** The things a stream must never have: anyone's own pick, or anything to tap. */
function expectSpoilerFree(container) {
  expect(container.querySelectorAll("[data-mine]")).toHaveLength(0);
  expect(container.querySelectorAll("[data-play]:not([disabled])")).toHaveLength(0);
  expect(container.querySelectorAll("[data-host]")).toHaveLength(0);
}

test("connects with the room's stream key and shows the join screen", () => {
  const { container } = renderStream();
  expect(fake.sent).toContainEqual({ event: "watchRoom", payload: { code: "TEST", key: room.streamKey } });
  deliver(room.viewForStream());
  expect(container.querySelector('main[data-phase="lobby"]')).not.toBeNull();
  expect(screen.getAllByText("TEST").length).toBeGreaterThan(0); // the room code, for viewers to join
  expect(screen.getByText("Alexandria")).toBeInTheDocument();
  expectSpoilerFree(container);
});

test("a question shows on the stream without anyone's answer", () => {
  room.start(HOST);
  skipTo("r1_question");
  room.answer(HOST, room.question.impossible);
  room.answer(GUEST, room.question.correct);
  const { container } = renderStream();
  deliver(room.viewForStream());
  expect(screen.getByText(room.question.text)).toBeInTheDocument();
  for (const option of room.question.options) expect(screen.getByText(option)).toBeInTheDocument();
  expectSpoilerFree(container);
});

test("the spoiler check works: the host's own snapshot would show their pick", () => {
  room.start(HOST);
  skipTo("r1_question");
  room.answer(HOST, room.question.impossible);
  const { container } = renderStream();
  deliver(room.viewFor(HOST)); // what a leak would look like
  expect(container.querySelectorAll("[data-mine]").length).toBeGreaterThan(0);
});

test("the grid shows on the stream without anyone's picks", () => {
  room.settings.qualifierQuestions = 3;
  room.start(HOST);
  skipTo("grid_play");
  room.gridPick(HOST, room.grid.tiles.findIndex((t) => t.impossible));
  room.gridPick(GUEST, room.grid.tiles.findIndex((t) => !t.impossible));
  const { container } = renderStream();
  deliver(room.viewForStream());
  for (const t of room.grid.tiles) expect(screen.getByText(t.text)).toBeInTheDocument();
  expectSpoilerFree(container);
});

test("an expired link says so", () => {
  fake.reply = { error: "This stream link has expired. Open a new one from the game." };
  renderStream();
  expect(screen.getByText(/stream link has expired/)).toBeInTheDocument();
});
