const test = require("node:test");
const assert = require("node:assert");
const { check } = require("../scripts/check-questions");

// The question checker (npm run check-questions). Most of these cases come
// straight from review feedback on the question bank (PR #16).
const questions = require("../data/questions.json");
const grids = require("../data/grids.json");

const q = (over = {}) => ({ q: "Which planet is closest to the Sun?", correct: "Mercury", wrong: "Venus", impossible: "The Moon", why: "The Moon is a moon, not a planet.", ...over });
const grid = (over = {}) => ({
  lead: "Which term used in the game of chess…",
  ask: "…refers to one piece attacking two or more opposing pieces at the same time?",
  correct: "Fork",
  possible: ["En passant", "Stalemate", "En prise"],
  impossible: { Huff: "A draughts term", Trump: "A card-game term", "Box out": "A basketball term", "Bear off": "A backgammon term", "En garde": "A fencing term" },
  ...over,
});
const warningsFor = (input) => check({ questions: [], grids: [], ...input }).warnings.join("\n");
const errorsFor = (input) => check({ questions: [], grids: [], ...input }).errors.join("\n");

test("the built-in bank has no errors", () => {
  const { errors } = check({ questions, grids });
  assert.deepStrictEqual(errors, []);
});

test("good questions and grids pass cleanly", () => {
  assert.deepStrictEqual(check({ questions: [q()], grids: [grid()] }), { errors: [], warnings: [] });
  // A namesake that adds whole words is the point, not a problem.
  assert.strictEqual(warningsFor({ questions: [q({ q: "Who reached the Americas in 1492?", correct: "Christopher Columbus", wrong: "Vasco da Gama", impossible: "Columbus, Ohio" })] }), "");
  assert.strictEqual(warningsFor({ questions: [q({ correct: "Waterloo", wrong: "Leipzig", impossible: "Waterloo Station" })] }), "");
});

test("errors: missing parts, wrong grid shapes, duplicates", () => {
  assert.match(errorsFor({ questions: [q({ why: "" })] }), /"why" is missing/);
  assert.match(errorsFor({ questions: [q({ q: "Closest planet to the Sun" })] }), /should end with "\?"/);
  assert.match(errorsFor({ questions: [q({ wrong: "mercury" })] }), /two answers are the same/);
  assert.match(errorsFor({ questions: [q(), q()] }), /same question as question 1/);
  assert.match(errorsFor({ questions: [q({ colour: "red" })] }), /unknown field "colour"/);
  assert.match(errorsFor({ questions: [q({ topic: "knitting-but-wrong" })] }), /unknown topic/);
  assert.strictEqual(errorsFor({ questions: [q({ topic: "science" })] }), "");

  const four = grid();
  delete four.impossible.Huff;
  assert.match(errorsFor({ grids: [four] }), /exactly 5 impossible tiles \(has 4\)/);
  assert.match(errorsFor({ grids: [grid({ possible: ["En passant", "Stalemate"] })] }), /exactly 3 possible tiles/);
  assert.match(errorsFor({ grids: [grid({ impossible: { ...grid().impossible, Huff: "" } })] }), /"Huff" has no why/);
  assert.match(errorsFor({ grids: [grid({ lead: "Which term used in the game of chess" })] }), /lead should end with "…"/);
  assert.match(errorsFor({ grids: [grid({ possible: ["Fork", "Stalemate", "En prise"] })] }), /two tiles are the same/);
  assert.match(errorsFor({ grids: [grid(), grid()] }), /same grid as grid 1/);
  assert.match(errorsFor({ questions: [q({ correct: "x".repeat(41) })] }), /an answer is 41 characters/);
});

test("feedback: 'Remove the \"House\" prefix on the impossible answers'", () => {
  const houses = { "House Stark": "a", "House Lannister": "b", "House Targaryen": "c", Slytherin: "d", Ravenclaw: "e" };
  assert.match(warningsFor({ grids: [grid({ impossible: houses })] }), /3 impossible tiles start with "house"/);
});

test("feedback: 'Get rid of the princess before all the impossible answers'", () => {
  const princesses = { "Princess Peach": "a", "Princess Zelda": "b", "Princess Leia": "c", "Princess Fiona": "d", Elsa: "e" };
  assert.match(warningsFor({ grids: [grid({ impossible: princesses })] }), /4 impossible tiles start with "princess"/);
});

test("feedback: 'only a single answer is numerical so it's really obvious'", () => {
  assert.match(warningsFor({ grids: [grid({ correct: "1989", possible: ["Red", "Reputation", "Lover"] })] }), /only one answer is a number \("1989"\)/);
  assert.match(warningsFor({ questions: [q({ correct: "1969", wrong: "Apollo", impossible: "The Moon" })] }), /only one answer is a number/);
  // Numbers written as words keep digits company, and a lone number word is often a namesake.
  assert.strictEqual(warningsFor({ questions: [q({ correct: "One billion", wrong: "100 million", impossible: "Infinity" })] }), "");
  assert.strictEqual(warningsFor({ questions: [q({ correct: "Henry VIII", wrong: "Henry VII", impossible: "SIX" })] }), "");
});

test("feedback: surnames on one side only ('the friends characters do not have' surnames)", () => {
  const w = warningsFor({
    grids: [
      grid({
        correct: "Ross",
        possible: ["Rachel", "Monica", "Joey"],
        impossible: { "Homer Simpson": "a", "Ted Mosby": "b", "Sheldon Cooper": "c", "Leslie Knope": "d", "Michael Scott": "e" },
      }),
    ],
  });
  assert.match(w, /surnames on one side only/);
});

test("feedback: 'subreddit is dumb when the correct answer is reddit'", () => {
  assert.match(warningsFor({ questions: [q({ correct: "Reddit", wrong: "Tumblr", impossible: "Subreddit" })] }), /glued inside a word/);
});

test("'modern' questions need the year they were true", () => {
  assert.match(warningsFor({ questions: [q({ topic: "modern" })] }), /need a "year"/);
  assert.strictEqual(warningsFor({ questions: [q({ topic: "modern", year: 2026 })] }), "");
  assert.match(errorsFor({ questions: [q({ year: "2026" })] }), /"year" must be a whole year/);
});

test("feedback: 'Lord Lamington isn't an ingredient and it also starts with lord'", () => {
  assert.match(
    warningsFor({ questions: [q({ correct: "Desiccated coconut", wrong: "Hundreds and thousands", impossible: "Lord Lamington" })] }),
    /starts with a title \("Lord Lamington"\)/
  );
  // A title on every side is fine, e.g. a question about kings.
  assert.strictEqual(warningsFor({ questions: [q({ correct: "King Charles III", wrong: "King George VI", impossible: "King's Cross" })] }), "");
});
