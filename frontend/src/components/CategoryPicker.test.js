import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import CategoryPicker from "./CategoryPicker";

const categories = [
  { id: "tv-film", name: "TV & Film", topics: [{ id: "tv", name: "TV", questions: 16, grids: 2 }, { id: "sitcoms", name: "Sitcoms", questions: 39, grids: 4 }] },
  { id: "places", name: "Places", topics: [{ id: "geography", name: "Geography", questions: 38, grids: 8 }] },
];
const stateWith = (topics, check = { ok: true, questions: 93, grids: 14 }) => ({ categories, settings: { topics }, categoryCheck: check });
const gameThatRecords = () => {
  const sent = [];
  return { sent, send: async (event, payload) => (sent.push({ event, payload }), { ok: true }) };
};

test("guests see the choice but can't change it", () => {
  render(<CategoryPicker state={stateWith(["geography"])} game={gameThatRecords()} disabled />);
  expect(screen.getByText("Places")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Choose" })).toBeNull();
});

test("everything chosen reads as all categories", () => {
  render(<CategoryPicker state={stateWith(null)} game={gameThatRecords()} />);
  expect(screen.getByText("All categories")).toBeInTheDocument();
});

test("the host unticks a category, and picks topics inside one", async () => {
  const game = gameThatRecords();
  const { rerender } = render(<CategoryPicker state={stateWith(null)} game={game} />);
  fireEvent.click(screen.getByRole("button", { name: "Choose" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Places/ }));
  expect(game.sent.pop()).toEqual({ event: "updateSettings", payload: { topics: ["tv", "sitcoms"] } });

  rerender(<CategoryPicker state={stateWith(["tv", "sitcoms"])} game={game} />);
  expect(screen.getByText("TV & Film", { selector: "p" })).toBeInTheDocument(); // the summary
  fireEvent.click(screen.getByRole("button", { name: "Show topics in TV & Film" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /^TV\s*16 q/ })); // the TV topic, not the TV & Film category
  expect(game.sent.pop()).toEqual({ event: "updateSettings", payload: { topics: ["sitcoms"] } });

  rerender(<CategoryPicker state={stateWith(["sitcoms"])} game={game} />);
  expect(screen.getByRole("checkbox", { name: /TV & Film/ })).toHaveAttribute("aria-checked", "mixed");
  expect(screen.getByText("TV & Film (some)")).toBeInTheDocument();
});

test("the last category can't be unticked", () => {
  const game = gameThatRecords();
  render(<CategoryPicker state={stateWith(["geography"])} game={game} />);
  fireEvent.click(screen.getByRole("button", { name: "Choose" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Places/ }));
  expect(game.sent).toHaveLength(0);
  expect(screen.getByText("Keep at least one category.")).toBeInTheDocument();
});

test("too-thin picks show the reason the game can't start", () => {
  const reason = "Your categories have 2 grids, and this game has 3. Add a category, or choose fewer grids.";
  render(<CategoryPicker state={stateWith(["geography"], { ok: false, reason })} game={gameThatRecords()} disabled />);
  expect(screen.getByText(reason)).toBeInTheDocument();
});
