#!/usr/bin/env node
/**
 * Checks the question bank for the mechanical rules in docs/QUESTION_GUIDE.md.
 *
 *   npm run check-questions           errors and warnings for the whole bank
 *   npm run check-questions -- --strict   warnings count as failures too
 *
 * Errors break the game or the rules outright (missing fields, a grid without
 * 5 impossible tiles, duplicates) and always fail. Warnings are likely
 * giveaways (a shared prefix on the impossible tiles, a lone number); each one
 * needs fixing or a good reason. Exits 1 when anything fails.
 *
 * It can't judge whether a question is fun, fair or true. That's what the
 * guide, the reviewer and the players' flags are for.
 */
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "data");
const TOPICS = JSON.parse(fs.readFileSync(path.join(DATA, "topics.json"), "utf8"));

// Limits, measured against the bank (which sits well inside them) and what fits on a 360px phone.
const LIMITS = {
  question: { warn: 100, error: 140 },
  answer: { warn: 28, error: 40 },
  why: { warn: 120, error: 160 },
  tile: { warn: 28, error: 34 },
  gridWhy: { warn: 70, error: 100 },
  gridText: { warn: 120, error: 150 },
};

// Keeps letters and numbers in any script (so "H₂O" and "H₂O₂" stay different).
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const words = (s) => norm(s).split(" ").filter(Boolean);
const NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|dozen|half|a";
const isDigits = (s) => /^[\s$£€~≈]*[\d][\d,.\s]*(%|k|m|bn|million|billion|years?|km|miles?|m|cm|kg|°c|°f)?\s*$/i.test(String(s));
const isNumberWords = (s) => new RegExp(`^(${NUMBER_WORDS})([\\s-](${NUMBER_WORDS}|and))*$`, "i").test(String(s).trim());
const startsWithThe = (s) => /^the\s/i.test(String(s).trim());
const filled = (s) => typeof s === "string" && s.trim().length > 0;

function lengthCheck(out, where, label, text, limit) {
  const n = String(text).length;
  if (n > limit.error) out.errors.push(`${where}: ${label} is ${n} characters (the most is ${limit.error}): "${text}"`);
  else if (n > limit.warn) out.warnings.push(`${where}: ${label} is long (${n} characters; try to stay under ${limit.warn}): "${text}"`);
}

/** Shared-format giveaways: a group of answers that look different from the rest. */
function formatGiveaways(out, where, possible, impossible, { kind }) {
  const all = [...possible, ...impossible];
  const imp = kind === "question" ? "the impossible answer" : "the impossible tiles";

  // A lone number: "only a single answer is numerical so it's really obvious". Number words
  // ("One billion") count as numbers alongside digits, but only digits stand out on their own
  // ("SIX", the musical, is a namesake, not a giveaway).
  const digits = all.filter(isDigits);
  const numbers = all.filter((a) => isDigits(a) || isNumberWords(a));
  if (digits.length === 1 && numbers.length === 1) out.warnings.push(`${where}: only one answer is a number ("${digits[0]}"), which gives it away`);

  // "The" on one side only.
  const theImp = impossible.filter(startsWithThe).length;
  const thePos = possible.filter(startsWithThe).length;
  // (Questions aren't checked for this: "The Moon" among planets is fine with three answers.)

  // A title on the impossible side only ("Lord Lamington" among cake toppings) gives it away.
  const TITLE = /^(lord|lady|sir|dame|king|queen|prince|princess|saint|st\.?|mr\.?|mrs\.?|ms\.?|dr\.?|captain|general|president|pope)\s/i;
  const titled = impossible.filter((t) => TITLE.test(String(t).trim()));
  if (kind === "question" && titled.length && !possible.some((t) => TITLE.test(String(t).trim()))) {
    out.warnings.push(`${where}: only the impossible answer starts with a title ("${titled[0]}"), which gives it away`);
  }
  if (kind === "grid" && theImp >= 3 && thePos === 0) out.warnings.push(`${where}: most impossible tiles start with "The" and no possible ones do`);
  if (kind === "grid" && thePos >= 3 && theImp === 0) out.warnings.push(`${where}: most possible tiles start with "The" and no impossible ones do`);

  if (kind !== "grid") return;
  // A shared first word on the impossible tiles, like "Princess …" or "House …".
  const first = (s) => words(s)[0];
  const counts = {};
  for (const t of impossible) counts[first(t)] = (counts[first(t)] || 0) + 1;
  for (const [w, n] of Object.entries(counts)) {
    if (w && w !== "the" && n >= 3 && !possible.some((t) => first(t) === w)) {
      out.warnings.push(`${where}: ${n} impossible tiles start with "${w}" and no possible ones do, which gives them away`);
    }
  }
  // Surnames (or any extra words) on one side only.
  const multi = (xs) => xs.filter((t) => words(t).length >= 2).length;
  const pm = multi(possible), im = multi(impossible);
  if (pm >= possible.length - 1 && im <= 1) out.warnings.push(`${where}: the possible tiles have two or more words but ${imp} mostly don't (surnames on one side only?)`);
  if (im >= impossible.length - 1 && pm <= 1) out.warnings.push(`${where}: ${imp} have two or more words but the possible tiles mostly don't (surnames on one side only?)`);
}

function checkTopic(out, where, item) {
  if (item.topic === undefined) return;
  if (!TOPICS.includes(item.topic)) out.errors.push(`${where}: unknown topic "${item.topic}" (see data/topics.json)`);
}

function checkQuestion(out, q, i, seen) {
  const where = `Question ${i + 1}${filled(q.q) ? ` ("${q.q.slice(0, 50)}${q.q.length > 50 ? "…" : ""}")` : ""}`;
  for (const f of ["q", "correct", "wrong", "impossible", "why"]) {
    if (!filled(q[f])) out.errors.push(`${where}: "${f}" is missing or empty`);
  }
  if (!filled(q.q) || !filled(q.correct) || !filled(q.wrong) || !filled(q.impossible)) return;
  for (const k of Object.keys(q)) {
    if (!["q", "correct", "wrong", "impossible", "why", "hard", "topic", "year"].includes(k)) out.errors.push(`${where}: unknown field "${k}"`);
  }
  if (q.hard !== undefined && typeof q.hard !== "boolean") out.errors.push(`${where}: "hard" must be true or false`);
  if (q.year !== undefined && !Number.isInteger(q.year)) out.errors.push(`${where}: "year" must be a whole year, like 2026`);
  checkTopic(out, where, q);
  if (q.topic === "modern" && q.year === undefined) out.warnings.push(`${where}: "modern" questions need a "year" (when it was true), so they can be reviewed as they age`);
  if (!q.q.trim().endsWith("?")) out.errors.push(`${where}: the question should end with "?"`);

  const key = norm(q.q);
  if (seen.has(key)) out.errors.push(`${where}: same question as question ${seen.get(key) + 1}`);
  else seen.set(key, i);

  const answers = [q.correct, q.wrong, q.impossible];
  if (new Set(answers.map(norm)).size < 3) out.errors.push(`${where}: two answers are the same`);
  // "Subreddit" for "Reddit": the right answer glued inside a word is confusing. A namesake that
  // adds whole words ("Waterloo Station" for "Waterloo", "Columbus, Ohio") is the point, so that's fine.
  const imp = norm(q.impossible), cor = norm(q.correct);
  if (cor.length >= 3 && imp.includes(cor) && !` ${imp} `.includes(` ${cor} `)) {
    out.warnings.push(`${where}: the impossible answer has the correct one glued inside a word ("${q.impossible}" / "${q.correct}"), which is confusing rather than impossible`);
  }

  lengthCheck(out, where, "the question", q.q, LIMITS.question);
  for (const a of answers) lengthCheck(out, where, "an answer", a, LIMITS.answer);
  if (filled(q.why)) lengthCheck(out, where, "the why", q.why, LIMITS.why);
  formatGiveaways(out, where, [q.correct, q.wrong], [q.impossible], { kind: "question" });
}

function checkGrid(out, g, i, seen) {
  const where = `Grid ${i + 1}${filled(g.lead) ? ` ("${g.lead.slice(0, 45)}")` : ""}`;
  for (const f of ["lead", "ask", "correct"]) if (!filled(g[f])) out.errors.push(`${where}: "${f}" is missing or empty`);
  if (!Array.isArray(g.possible)) out.errors.push(`${where}: "possible" must be a list`);
  if (!g.impossible || typeof g.impossible !== "object" || Array.isArray(g.impossible)) out.errors.push(`${where}: "impossible" must map each tile to its why`);
  if (out.errors.some((e) => e.startsWith(where))) return;
  for (const k of Object.keys(g)) {
    if (!["lead", "ask", "correct", "possible", "impossible", "topic", "year"].includes(k)) out.errors.push(`${where}: unknown field "${k}"`);
  }
  checkTopic(out, where, g);

  if (!/(…|\.\.\.)$/.test(g.lead.trim())) out.errors.push(`${where}: the lead should end with "…" (it's the first half of the question)`);
  if (!/^(…|\.\.\.)/.test(g.ask.trim())) out.errors.push(`${where}: the ask should start with "…" (it finishes the lead)`);
  if (!g.ask.trim().endsWith("?")) out.errors.push(`${where}: the ask should end with "?"`);

  const key = norm(`${g.lead} ${g.ask}`);
  if (seen.has(key)) out.errors.push(`${where}: same grid as grid ${seen.get(key) + 1}`);
  else seen.set(key, i);

  const possible = [g.correct, ...g.possible];
  const impossible = Object.keys(g.impossible);
  if (g.possible.length !== 3) out.errors.push(`${where}: needs exactly 3 possible tiles besides the correct one (has ${g.possible.length})`);
  if (impossible.length !== 5) out.errors.push(`${where}: needs exactly 5 impossible tiles (has ${impossible.length})`);
  const tiles = [...possible, ...impossible];
  if (new Set(tiles.map(norm)).size !== tiles.length) out.errors.push(`${where}: two tiles are the same`);
  for (const [t, why] of Object.entries(g.impossible)) {
    if (!filled(why)) out.errors.push(`${where}: impossible tile "${t}" has no why`);
    else lengthCheck(out, where, `the why for "${t}"`, why, LIMITS.gridWhy);
  }
  for (const t of tiles) lengthCheck(out, where, "a tile", t, LIMITS.tile);
  lengthCheck(out, where, "the lead and ask together", `${g.lead} ${g.ask}`, LIMITS.gridText);
  formatGiveaways(out, where, possible, impossible, { kind: "grid" });
}

/** Checks questions and grids; returns { errors, warnings }. */
function check({ questions, grids }) {
  const out = { errors: [], warnings: [] };
  const seenQ = new Map();
  const seenG = new Map();
  questions.forEach((q, i) => checkQuestion(out, q, i, seenQ));
  grids.forEach((g, i) => checkGrid(out, g, i, seenG));
  return out;
}

function main() {
  const strict = process.argv.includes("--strict");
  const unknown = process.argv.slice(2).filter((a) => a !== "--strict");
  if (unknown.length) {
    console.error(`Unknown option "${unknown[0]}". Usage: npm run check-questions [-- --strict]`);
    process.exit(2);
  }
  const load = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
  let questions, grids;
  try {
    questions = load("questions.json");
    grids = load("grids.json");
  } catch (err) {
    console.error(`Couldn't read the question files: ${err.message}`);
    process.exit(1);
  }
  const { errors, warnings } = check({ questions, grids });
  console.log(`Checked ${questions.length} questions and ${grids.length} grids.`);
  for (const e of errors) console.log(`ERROR  ${e}`);
  for (const w of warnings) console.log(`WARN   ${w}`);
  console.log(`${errors.length} error(s), ${warnings.length} warning(s).`);
  process.exit(errors.length || (strict && warnings.length) ? 1 : 0);
}

if (require.main === module) main();

module.exports = { check, LIMITS, TOPICS };
