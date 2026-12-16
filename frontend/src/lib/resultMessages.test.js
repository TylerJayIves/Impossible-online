import { resultMessage } from "./resultMessages";

const players = [
  { id: "ace", name: "Ace" },
  { id: "bea", name: "Bea" },
  { id: "cal", name: "Cal" },
];
const settings = { jackpot: 10000 };

const msg = (kind, result, reveal = {}, youId = "bea") =>
  resultMessage(kind, { result, reveal: { spared: false, ...reveal }, settings, players, youId });

describe("Qualifier", () => {
  test.each([
    [{ result: "correct", delta: 147 }, {}, "Correct! +147", "correct"],
    [{ result: "wrong", delta: 0 }, {}, "Wrong answer, no points.", "wrong"],
    [{ result: "timeout", delta: 0 }, {}, "Too slow! No answer.", "timeout"],
    [{ result: "frozen", delta: 0 }, {}, "You were frozen for this one.", "frozen"],
    [{ result: "impossible", delta: -100 }, {}, "IMPOSSIBLE! −100 and frozen for the next question.", "impossible"],
    [{ result: "impossible", delta: -100 }, { spared: true }, "Everyone went impossible! −100, but nobody is frozen.", "impossible"],
  ])("%o with %o", (result, reveal, text, tone) => {
    expect(msg("r1", result, reveal)).toEqual({ text, tone });
  });
});

describe("The Final", () => {
  test.each([
    [{ result: "correct", delta: 100 }, {}, "Correct! +100", "correct"],
    [{ result: "wrong", lives: 2, out: false }, { spared: true }, "That would have knocked out everyone left, so nobody goes!", "wrong"],
    [{ result: "impossible", lives: 0, out: true }, {}, "IMPOSSIBLE! You're out of The Final.", "impossible"],
    [{ result: "wrong", lives: 1, out: false }, {}, "Wrong answer: you lose a life (1 left).", "wrong"],
    [{ result: "timeout", lives: 2, out: false }, {}, "Too slow: you lose a life (2 left).", "timeout"],
    [{ result: "wrong", lives: 0, out: true }, {}, "Wrong answer, and that was your last life. You're out!", "wrong"],
    [{ result: "timeout", lives: 0, out: true }, {}, "Too slow, and that was your last life. You're out!", "timeout"],
  ])("%o with %o", (result, reveal, text, tone) => {
    expect(msg("final", result, reveal)).toEqual({ text, tone });
  });
});

describe("Jackpot", () => {
  const won = { previousChampion: "ace", stolenBy: null, jackpotWon: true };
  const stolen = { previousChampion: "ace", stolenBy: "cal", jackpotWon: false };
  const kept = { previousChampion: "ace", stolenBy: null, jackpotWon: false };

  test("the gambler", () => {
    expect(msg("jackpot", { result: "correct" }, won, "ace")).toEqual({ text: "You won £10,000, and the crown is yours!", tone: "gold" });
    expect(msg("jackpot", { result: "wrong" }, stolen, "ace")).toEqual({ text: "Wrong! Cal stole your crown.", tone: "wrong" });
    expect(msg("jackpot", { result: "impossible" }, stolen, "ace")).toEqual({ text: "IMPOSSIBLE! Cal stole your crown.", tone: "impossible" });
    expect(msg("jackpot", { result: "timeout" }, kept, "ace")).toEqual({ text: "You lost the money, but nobody could steal your crown.", tone: "timeout" });
  });

  test("the thief", () => {
    expect(msg("jackpot", { result: "correct" }, stolen, "cal")).toEqual({ text: "You stole the crown!", tone: "gold" });
  });

  test("everyone else", () => {
    expect(msg("jackpot", { result: "correct" }, won)).toEqual({ text: "Correct, but Ace got it too. No steal.", tone: "correct" });
    expect(msg("jackpot", { result: "correct" }, stolen)).toEqual({ text: "Correct, but Cal was faster.", tone: "correct" });
    expect(msg("jackpot", { result: "impossible" }, stolen)).toEqual({ text: "IMPOSSIBLE! Enjoy your dunce hat.", tone: "impossible" });
    expect(msg("jackpot", { result: "wrong" }, kept)).toEqual({ text: "Wrong answer. No steal for you.", tone: "wrong" });
    expect(msg("jackpot", { result: "timeout" }, kept)).toEqual({ text: "Too slow! No answer.", tone: "timeout" });
  });
});
