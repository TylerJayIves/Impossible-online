# Impossible Online

A real-time multiplayer quiz game inspired by the BBC One show *Impossible*. Every question has a **right** answer, a **wrong** answer and an **impossible** answer, one that can't be true however you look at it. Avoid the impossible!

## How the game plays

| Round | What happens |
|---|---|
| **1 · The Qualifier** | Everyone answers at once. Correct = 100 points + up to 50 speed bonus. Pick the impossible answer and you lose 100 and are **frozen out of the next question**. Nobody is knocked out: your score decides your lives in The Final. |
| **2 · The Grid** | A two-part question. Part 1 shows only the start (*"Which term used in the game of chess…"*) and 9 answers, 5 of which are impossible. Find them one at a time: each is worth 100 points and **£100 for the prize pot**. Hit a *possible* answer and you **bust**, losing that grid's haul. Bank whenever you like; clear all five for +250. Part 2 reveals the rest (*"…refers to one piece attacking two or more pieces at once?"*): pick the one correct answer for **+200 and £200**, even if you busted. Everyone plays every grid. |
| **3 · The Final** | A survival round for everyone. Your standing earns you lives: the top third start with **3**, the middle third **2**, the bottom third **1**. A wrong answer or running out of time costs a life; an impossible answer knocks you **out instantly**. Questions get harder as the field thins out; the last one standing is the champion (after 15 questions, the highest score still standing wins). |
| **Jackpot** | Crown on the line. The champion takes the prize pot and keeps the crown, or gambles on one hard question for £10,000. Everyone else answers it too: if the champion gets it wrong, the **fastest correct answer steals the crown**. Pick the impossible answer and you earn a dunce hat. |

**Host controls:** the host can **freeze the clock** for everyone at any point (⏸ button or the P key). Players can still answer while it is frozen, so nobody gets timed out; once everyone has answered, the game carries on by itself.

**Categories:** the host chooses which categories the questions and grids come from: tick whole categories (TV & Film, Music, Games & Internet, Science & Nature, Food & Home, Sport & Cars, Places, History & Crime, Myths & Beliefs, Books & Learning, Everyday & Modern), or open one to pick the topics inside it. Each shows how many questions it has. If the picks can't fill a game with the current settings (Round 1's questions plus about 11 more, and one grid per Grid round), **Start the show** is disabled with the reason and what to change. Players see the choice. Within a game no question repeats; a Final that runs long enough to use up the picks borrows from other categories rather than break. Categories and topics are in `impossible-online-backend/data/categories.json`.

**Game settings:** in the lobby the host sets the number of **Qualifier questions** (3–20, default 10), **Grids** (1–9, default 3) and the **Pace**: Normal, Relaxed (×1.5), Slow (×2) or Very slow (×3). Pace stretches every screen and answer clock (Round 1 answers take 15 seconds at Normal), which suits big groups or slower reactors, and can also be changed from the pause screen mid-game. Each setting is a slider with a gold marker at the normal game's value and a Reset button once it's moved, and the numbers can be typed in too. Players see the same sliders, greyed out, so everyone can tell how far from a normal game the host has set things.

**Streaming:** hosts get a **Stream view** button (in the header, and a "Streaming this game?" card in the lobby). It opens a spoiler-free view of the game for OBS: the questions, timer, reveals, scoreboard, studio feed and emoji reactions, plus the join address and room code so chat can play along. It never shows anyone's answers or grid picks before the reveal, and has no buttons, so you can put it on stream and play in your own tab off camera. It scales to fill the window (an OBS Browser Source at 1920×1080 works best; use "Copy link for OBS"), and shrinks screens that would be too tall, since a stream can't scroll. The link (`/stream/CODE#key`) has a secret key that only the host gets; anyone with it can watch, but not play or control the game.

**Flagging questions:** every reveal has a small **Flag** button at the top, so players can report a question on the spot: "Impossible one isn't", "Too easy" or "Something's wrong". The host sees the flagged questions (most-flagged first, with who flagged them and why) on the results screen and in the lobby, collected across every game in the room, and **Copy list** gives a checklist ready to paste into a GitHub issue. With a database connected, flags are also saved permanently, and the **/flags** page lists every flagged question across every game (see [Saving flagged questions](#saving-flagged-questions)). Each flag is also written to the server log as a `[flag]` line.

**Audience predictions:** players knocked out of The Final, and anyone watching, keep playing for audience points on their own leaderboard. They can back a champion (100 for every rival still in the game when they pick, so early picks pay more), play along with every question (+50, or −50 for an impossible answer), call who finds the most impossible answers in each grid (+100) and call whether the champion takes the money or gambles (+100). The top scorer is named Best predictor.

**How to play:** a 7-step interactive tour (the ? button, or the "New to Impossible?" prompt first-time players see on the home screen and in the lobby). Players try an example question and a mini grid rather than reading rules.

There are also room codes and invite links, bots for solo play or filling a room, host settings, spectators, emoji reactions, sound effects, reconnecting after a refresh, and keyboard shortcuts (1/2/3 or A/B/C).

## Running it locally

Requires Node 18+.

```bash
npm run install:all

# Terminal 1: game server on :5000
npm run dev:server        # or: cd impossible-online-backend && npm run dev:fast  (all timers ~3x faster)

# Terminal 2: React dev server on :3000
npm run dev:client
```

Open http://localhost:3000, host a game, then join from another tab (or add bots). Each browser tab is a separate player.

### Playtesting

`npm run playtest` builds the app, then plays a whole game in real browsers, with a host on a laptop, two phones (360×640 and 390×844) and two bots, and reports what broke. It takes about two minutes. Use `npm run playtest:quick` to skip the build. Options go after `--`: `--headed` to watch, `--bots 9` for a full 12-player game, `--games 3` to play several in a row, `--categories tv-film,places` to choose categories in the lobby's picker first, `--url https://…` to play against a running server. A mistyped option stops it straight away with an error, rather than quietly running a different test.

It checks things that should hold whatever the rounds look like: no browser errors, the game never gets stuck and reaches the results, every screen starts at the top on phones, nothing covers a button players need, the host's Next / End now buttons work, and removing a bot and a phone player mid-game works. Buttons that need scrolling on a phone are listed as notes. Screenshots of every screen on every device go to `playtest/results/latest/index.html`.

It doesn't follow a script of rounds: on every screen, each device taps whatever the game marks as playable. **When you add a button players can tap, give it a `data-play` attribute** (host-only controls get `data-host`) and the playtest will use it. The first time, run `npm install` in the repo root (and `npx playwright install chromium` if you don't have Chromium for Playwright).

### Production

```bash
npm run build   # builds the React app into frontend/build
npm start       # the Express server serves the app and the game on $PORT
```

### Deploying to Render (free)

`render.yaml` describes the whole setup, so there's nothing to configure by hand.

1. Sign in at [render.com](https://render.com) with your GitHub account.
2. **New → Blueprint**, pick this repository and the branch to deploy, then **Apply**.
3. Wait for the first build (a few minutes). Render gives you an address like `https://impossible-online.onrender.com`. Send that to the people you want to play with.

Every push to that branch redeploys automatically. On the free plan the server sleeps after about 15 minutes with nobody connected, so the first visit after a break takes up to a minute to wake it. Games in progress are lost if it restarts, which happens on every deploy.

### Configuration (`impossible-online-backend/.env`, see `.env.example`)

| Variable | Purpose |
|---|---|
| `PORT` | Server port (default 5000) |
| `DATABASE_URL` | Optional Postgres. **Flagged questions** are saved to it permanently (the `question_flags` table is created on start), and any questions stored in it are **merged** with the built-in bank. Without it the game uses the built-in questions, and flags last only as long as the room. |
| `ADMIN_KEY` | Secret for the **/flags** page (and `/api/flags`). Without it they're switched off. Use a long random value. |
| `PGSSL` | `false` to disable SSL for remote databases |
| `CLIENT_ORIGIN` | Restrict which site may connect (default: any) |
| `TIMING_SCALE` | Multiply every timer, e.g. `0.3` for fast testing |

For a frontend hosted separately from the server, build it with `REACT_APP_SERVER_URL=https://your-server`.

### Saving flagged questions

With a database connected, every flag is kept across games and restarts. To set it up on Render:

1. **New → Postgres**, on the free plan, in the same region as the game.
2. In the database's page, copy its **Internal Database URL**.
3. In the game's web service, under **Environment**, add `DATABASE_URL` (that URL) and `ADMIN_KEY` (a long random secret), then save. The service redeploys.
4. Check `/api/health` shows `"flagStorage": true`.

Then open **/flags** on the site and enter the admin key to see every flagged question, most-flagged first, with **Copy list** for a GitHub issue. From your own computer, `DATABASE_URL=<External Database URL> npm run flags --prefix impossible-online-backend` prints the same list (add `-- --days 7` for the last week).

The database tests run only when given a throwaway database: `TEST_DATABASE_URL=postgres://... npm test --prefix impossible-online-backend`. They drop and recreate the `question_flags` table, so never point them at the real one.

### Questions

* Built-in: `impossible-online-backend/data/questions.json` (qualifier, final and jackpot questions; mark harder ones `"hard": true` for the jackpot) and `data/grids.json` (two-part grids: `lead` + `ask`, 1 `correct`, 3 more `possible`, 5 `impossible` each with a reason shown at the reveal).
* Database: `db/schema.sql` matches the original `questions` / `grid_questions` tables (plus an optional `hard` column). `npm run db:seed` copies the built-in questions into your database.
* **Writing questions:** [`docs/QUESTION_GUIDE.md`](docs/QUESTION_GUIDE.md) has every rule for a good impossible answer and grid, with real examples from review feedback. Tag new questions with a `topic` from `data/topics.json`.
* **Checking them:** `npm run check-questions` finds missing parts, wrong grid shapes, duplicates and formatting giveaways (like a shared "House" prefix on the impossible tiles). Errors fail `npm test`; add `-- --strict` to fail on warnings too.
* **The question-writer agent:** in Claude Code, ask for it by name, e.g. *"Use the question-writer agent to write 10 questions about baking"* or *"…to fix these flagged questions: (paste the Copy list)"*. It follows the guide, runs the checker, lists any facts it wasn't sure of, and leaves the changes for you to review. It's defined in `.claude/agents/question-writer.md`.

## Project layout

```
impossible-online-backend/
  server.js            Express + Socket.IO: rooms, events, serves the built app
  game/Room.js         The game engine (state machine for every round, scoring, bots)
  game/rooms.js        Room codes and per-player state broadcasts
  game/questionBank.js Built-in + Postgres questions, no repeats within a room
  test/                node:test suite (npm test)
frontend/src/
  App.js               Shell, phase routing, sound cues
  lib/                 socket connection, game hook, synthesised sound effects
  components/          Home, Lobby, QuestionStage, GridStage, intros, results, scoreboard
```

The server is authoritative: clients only send intents (answer, pick a tile, bank) and each player receives their own snapshot of the state. Correct and impossible answers are never sent to the browser until the reveal, so nobody can cheat by reading network traffic.
