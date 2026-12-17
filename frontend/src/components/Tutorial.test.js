import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { HowToPlay, NewPlayerNudge } from "./Tutorial";

// Keep the tour off the network and silent.
jest.mock("../lib/socket", () => ({
  session: { muted: () => true, tutorialSeen: jest.fn(() => false), setTutorialSeen: jest.fn() },
}));
const mockSession = require("../lib/socket").session;

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));

test("the example question explains the impossible answer", () => {
  render(<HowToPlay onClose={() => {}} />);
  expect(screen.getByText("Welcome to Impossible")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /The Moon/ }));
  expect(screen.getByText(/The Moon isn't a planet at all/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Try a different answer"));
  fireEvent.click(screen.getByRole("button", { name: /Mercury/ }));
  expect(screen.getByText(/That's 100 points/)).toBeInTheDocument();
});

test("steps move with Next, Back, the dots and the arrow keys", () => {
  render(<HowToPlay onClose={() => {}} />);
  next();
  expect(screen.getByText("The Qualifier")).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(screen.getByText("The Grid")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("The Qualifier")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: /Ready/ }));
  expect(screen.getByRole("button", { name: "Let's play" })).toBeInTheDocument();
});

test("the mini grid plays both halves: find, bust, then answer part 2", () => {
  render(<HowToPlay onClose={() => {}} />);
  fireEvent.click(screen.getByRole("tab", { name: /The Grid/ }));
  fireEvent.click(screen.getByRole("button", { name: "Huff" }));
  expect(screen.getByText(/Huff is from draughts/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Stalemate" }));
  expect(screen.getByText(/Bust! Stalemate really is a chess term/)).toBeInTheDocument();
  expect(screen.getByText(/refers to one piece attacking two/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fork" }));
  expect(screen.getByText(/That's 200 points/)).toBeInTheDocument();
});

test("closing the tour remembers it was seen, and the nudge hides for returning players", () => {
  const onClose = jest.fn();
  render(<HowToPlay onClose={onClose} />);
  fireEvent.click(screen.getByRole("button", { name: "Close how to play" }));
  expect(onClose).toHaveBeenCalled();
  expect(mockSession.setTutorialSeen).toHaveBeenCalled();

  const { container, rerender } = render(<NewPlayerNudge onOpen={() => {}} />);
  expect(screen.getByText("New to Impossible?")).toBeInTheDocument();
  mockSession.tutorialSeen.mockReturnValue(true);
  rerender(<NewPlayerNudge onOpen={() => {}} />);
  expect(container).toBeEmptyDOMElement();
});
