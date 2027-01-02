#!/usr/bin/env node
/**
 * Automated playtest: plays a whole game of Impossible in real browsers.
 *
 *   npm run playtest           build the frontend, then play a game
 *   npm run playtest:quick     play a game with the existing build
 *
 * Options (after `--`, e.g. `npm run playtest -- --headed`):
 *   --headed       show the browser windows
 *   --games N      play N games in a row (default 1)
 *   --bots N       bots to add (default 2; 9 makes a full 12-player game)
 *   --categories a,b   choose these categories in the lobby's picker (ids from
 *                  impossible-online-backend/data/categories.json), e.g. tv-film,places
 *   --url URL      play against a running server, e.g. the live site,
 *                  instead of starting one here
 *
 * It doesn't know the rounds. On every screen, each device does whatever a
 * player could do there: it taps the buttons the game marks with
 * `data-play`, and the host uses the buttons marked `data-host`. So when the
 * rounds change, this keeps working, as long as new buttons a player can tap
 * get a `data-play` marker. The only things it relies on are the
 * `main[data-phase]` attribute, the lobby, and a final "game_over" screen.
 *
 * The host also opens the stream view (the `data-host="stream"` button), and
 * every screen of it is checked for spoilers: it must never contain an
 * element marked `data-mine`, which the game puts on anything showing a
 * player's own pick.
 *
 * Results (screenshots of every screen on every device, and a report) go to
 * playtest/results/latest/. Open index.html there to flick through them.
 * Exits with code 1 if any check fails.
 */
const fs = require("fs");
const path = require("path");

/**
 * Reads the options, and stops straight away on anything it doesn't
 * understand, so a typo like `--bot 9` can't quietly run a different test.
 */
function readOptions(argv) {
  const usage = "Usage: npm run playtest -- [--headed] [--games N] [--bots N] [--categories a,b] [--url URL]";
  const fail = (msg) => {
    console.error(`${msg}\n${usage}`);
    process.exit(2);
  };
  const number = (name, value, min, max) => {
    const n = Number(value);
    if (value === undefined || !Number.isInteger(n) || n < min || n > max) fail(`--${name} needs a whole number from ${min} to ${max} (got "${value ?? ""}").`);
    return n;
  };
  const o = { headed: false, games: 1, bots: 2, url: null, categories: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--headed") o.headed = true;
    else if (a === "--games") o.games = number("games", argv[++i], 1, 20);
    else if (a === "--bots") o.bots = number("bots", argv[++i], 0, 9);
    else if (a === "--categories") {
      const ids = String(argv[++i] || "").split(",").map((x) => x.trim()).filter(Boolean);
      const known = require(path.join(__dirname, "..", "impossible-online-backend/data/categories.json")).map((c) => c.id);
      const bad = ids.filter((x) => !known.includes(x));
      if (!ids.length || bad.length) fail(`--categories needs category ids from categories.json${bad.length ? ` (unknown: ${bad.join(", ")})` : ""}. Known: ${known.join(", ")}.`);
      o.categories = ids;
    } else if (a === "--url") {
      o.url = argv[++i];
      if (!/^https?:\/\/\S+$/.test(o.url || "")) fail(`--url needs a web address like https://example.com (got "${o.url ?? ""}").`);
    } else fail(`Unknown option "${a}".`);
  }
  return o;
}
const OPTIONS = readOptions(process.argv.slice(2));
const HEADED = OPTIONS.headed;
const GAMES = OPTIONS.games;
const REMOTE = OPTIONS.url;
const ROOT = path.join(__dirname, "..");
const OUT = path.join(__dirname, "results", "latest");

let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("Playwright isn't installed. Run `npm install` in the repo root, then `npx playwright install chromium`.");
  process.exit(1);
}

// The devices at the table. Phones are the common small sizes.
const DEVICES = [
  { name: "Host", role: "host", viewport: { width: 1280, height: 860 }, mobile: false },
  { name: "Ana", role: "phone", viewport: { width: 360, height: 640 }, mobile: true }, // small Android
  { name: "Ben", role: "phone", viewport: { width: 390, height: 844 }, mobile: true, kickMe: true }, // iPhone 12-15
];
const BOTS = OPTIONS.bots;
const STUCK_MS = 90000; // a screen that lasts longer than this means the game is stuck
const GAME_MS = 15 * 60000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

async function startServer() {
  if (REMOTE) return { url: REMOTE.replace(/\/$/, ""), close: async () => {} };
  if (!fs.existsSync(path.join(ROOT, "frontend/build/index.html"))) {
    console.error("No frontend build found. Run `npm run playtest` (which builds first) or `npm run build`.");
    process.exit(1);
  }
  process.env.DATABASE_URL = "";
  process.env.TIMING_SCALE = process.env.TIMING_SCALE || "0.5";
  const { server } = require(path.join(ROOT, "impossible-online-backend/server.js"));
  await new Promise((r) => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

async function playGame(browser, url, gameNo, report) {
  const { check, warn } = report;
  const tag = GAMES > 1 ? `g${gameNo}-` : "";
  const devices = [];
  for (const d of DEVICES) {
    const context = await browser.newContext({ viewport: d.viewport, isMobile: d.mobile, hasTouch: d.mobile });
    const page = await context.newPage();
    const dev = { ...d, page, label: `${d.name} (${d.viewport.width}x${d.viewport.height})`, gone: false };
    page.on("pageerror", (e) => report.errors.push(`${dev.label}: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && report.errors.push(`${dev.label}: ${m.text()}`));
    page.on("dialog", (dlg) => dlg.accept()); // confirm kicks, leaving, etc.
    await page.goto(url);
    devices.push(dev);
  }
  const host = devices[0];
  let stream = null;
  const phaseOf = (dev) => dev.page.getAttribute("main[data-phase]", "data-phase", { timeout: 500 }).catch(() => null);

  // Lobby: host creates the room, the phones join and scroll down like a real player would.
  await host.page.fill("#name", host.name);
  await host.page.click("text=Host a new game");
  const code = (await host.page.textContent("[data-room-code]")).trim();
  for (const dev of devices.slice(1)) {
    await dev.page.fill("#name", dev.name);
    await dev.page.fill('[aria-label="Room code"]', code);
    await dev.page.click("button:has-text('Join')");
    await dev.page.waitForSelector('main[data-phase="lobby"]');
    await dev.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  }
  for (let i = 0; i < BOTS; i++) await host.page.click("text=Add a bot");

  // Choose categories through the real picker, as a host would.
  if (OPTIONS.categories) {
    const tap = async (loc) => {
      await loc.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await loc.click();
      await sleep(250);
    };
    await tap(host.page.locator("[data-host=categories]"));
    // Tick the wanted ones first, so the last category is never unticked.
    for (const want of [true, false]) {
      for (const btn of await host.page.locator("[data-host=category]").all()) {
        const id = await btn.getAttribute("data-category-id");
        const checked = await btn.getAttribute("aria-checked");
        if (OPTIONS.categories.includes(id) === want && (want ? checked !== "true" : checked !== "false")) await tap(btn);
      }
    }
    const ticked = [];
    for (const btn of await host.page.locator("[data-host=category]").all()) {
      if ((await btn.getAttribute("aria-checked")) === "true") ticked.push(await btn.getAttribute("data-category-id"));
    }
    await tap(host.page.locator("[data-host=categories]"));
    check(ticked.sort().join() === [...OPTIONS.categories].sort().join(), `the host chose ${OPTIONS.categories.join(", ")} in the category picker${ticked.sort().join() === [...OPTIONS.categories].sort().join() ? "" : ` (ticked: ${ticked.join(", ")})`}`);
    const blocked = await host.page.isDisabled('[data-host="start"]');
    if (blocked) {
      const reason = await host.page.locator("text=/Your categories have/").first().textContent().catch(() => "no reason shown");
      check(false, `those categories can't start a game with these settings: ${reason.trim()}`);
      for (const dev of devices) await dev.page.context().close();
      return ["lobby"];
    }
    const guestSees = await devices[1].page.locator("text=Categories").first().locator("xpath=../..").textContent();
    check(!/All categories/.test(guestSees), "players see that the host narrowed the categories");
  }

  // The host opens the stream view, as they would before going live.
  const popup = host.page.waitForEvent("popup", { timeout: 5000 }).catch(() => null);
  await host.page.click("[data-host=stream]").catch(() => {});
  const streamPage = await popup;
  check(!!streamPage, "the host can open the stream view");
  if (streamPage) {
    await streamPage.setViewportSize({ width: 1920, height: 1080 });
    streamPage.on("pageerror", (e) => report.errors.push(`Stream view: ${e.message}`));
    streamPage.on("console", (m) => m.type() === "error" && report.errors.push(`Stream view: ${m.text()}`));
    const ok = await streamPage.waitForSelector('main[data-phase="lobby"]', { timeout: 8000 }).catch(() => null);
    check(!!ok, "the stream view connects and shows the lobby");
    const text = ok ? await streamPage.textContent("main") : "";
    check(text.includes(code), "the stream view shows the room code so viewers can join");
    await sleep(400);
    await streamPage.screenshot({ path: path.join(OUT, `${GAMES > 1 ? `g${gameNo}-` : ""}lobby-Stream.png`) });
    stream = { name: "Stream", role: "stream", page: streamPage, label: "Stream view (1920x1080)", spoilers: [], screens: 0 };
  }
  await host.page.click('[data-host="start"]');
  check((await host.page.waitForSelector('main:not([data-phase="lobby"])', { timeout: 5000 }).catch(() => null)) !== null, "the host can start the game");

  const screens = ["lobby"]; // phases in order
  const shot = new Set();
  let last = null;
  let since = Date.now();
  let actedThisScreen = new Map();
  let usedNext = 0, usedEndNow = 0, kickedBot = false, kickedPhone = false, flagged = 0;
  const start = Date.now();

  while (Date.now() - start < GAME_MS) {
    const phase = await phaseOf(host);
    if (!phase) { await sleep(200); continue; }
    if (phase !== last) {
      screens.push(phase);
      last = phase;
      since = Date.now();
      actedThisScreen = new Map();
      await screenChecks(devices.filter((d) => !d.gone).concat(stream ? [stream] : []), phase, { check, warn, shot, tag });
    }
    if (phase === "game_over") break;
    if (Date.now() - since > STUCK_MS) {
      check(false, `the game got stuck on "${phase}" for over ${STUCK_MS / 1000}s`);
      break;
    }

    // Every device does what a player could do on this screen.
    for (const dev of devices.filter((d) => !d.gone)) {
      if ((await phaseOf(dev)) !== phase) continue;
      const n = actedThisScreen.get(dev) || 0;
      if (n >= 6) continue;
      const buttons = await dev.page.$$("[data-play]:not([disabled])");
      const visible = [];
      for (const b of buttons) if (await b.isVisible()) visible.push(b);
      if (!visible.length) continue;
      // Bank-like buttons end your turn, so press them only after a few other taps.
      const kinds = await Promise.all(visible.map((b) => b.getAttribute("data-play")));
      const others = visible.filter((_, i) => kinds[i] !== "bank");
      const bank = visible.filter((_, i) => kinds[i] === "bank");
      const target = bank.length && (n >= 3 || !others.length) ? bank[0] : others.length ? pick(others) : null;
      if (!target) continue;
      const clicked = await target.click({ timeout: 1000 }).then(() => true).catch(() => false);
      if (clicked && (await target.getAttribute("data-play").catch(() => null)) === "flag") flagged++;
      actedThisScreen.set(dev, n + 1);
    }

    // Spoilers: while everyone plays, the stream view must never show anyone's pick.
    if (stream) {
      const mine = await stream.page.$$eval("[data-mine]", (els) => els.map((e) => e.textContent.trim().slice(0, 30))).catch(() => []);
      if (mine.length) stream.spoilers.push(`"${phase}": ${mine.join(", ")}`);
      if (!stream.hostShowedOwnPick && (await host.page.$("[data-mine]"))) stream.hostShowedOwnPick = true;
    }

    // Host moderation, once each per game: remove a bot, then later a phone player.
    if (!kickedBot && screens.length >= 3) {
      const humanNames = devices.map((d) => d.name);
      const kicks = await host.page.$$("[data-host=kick]");
      for (const k of kicks) {
        const name = await k.getAttribute("data-player-name");
        if (!humanNames.includes(name)) {
          await k.click();
          await sleep(500);
          const still = await host.page.$(`[data-host=kick][data-player-name="${name}"]`);
          check(!still, `the host can remove a bot (${name}) mid-game, on "${phase}"`);
          kickedBot = true;
          break;
        }
      }
    }
    const victim = devices.find((d) => d.kickMe && !d.gone);
    if (victim && !kickedPhone && screens.length >= 26) { // later in the game, where a kick is riskier
      const k = await host.page.$(`[data-host=kick][data-player-name="${victim.name}"]`);
      if (k) {
        kickedPhone = true;
        await k.click();
        const home = await victim.page.waitForSelector("#name", { timeout: 5000 }).catch(() => null);
        check(!!home, `${victim.name} is sent back to the home screen when removed, on "${phase}"`);
        await victim.page.fill('[aria-label="Room code"]', code).catch(() => {});
        await victim.page.click("button:has-text('Join')").catch(() => {});
        const back = await victim.page.waitForSelector("main[data-phase]", { timeout: 3000 }).catch(() => null);
        check(!back, `${victim.name} can't rejoin after being removed`);
        victim.gone = true;
      }
    }

    // The host speeds things along with Next / End now, like a host on stream would.
    const next = await host.page.$("[data-host=next]");
    const waited = Date.now() - since;
    if (next && waited > 1200) {
      const label = (await next.getAttribute("aria-label")) || "";
      const ending = /end/i.test(label);
      // While players answer, give them a moment first.
      if (!ending || waited > 3000) {
        const clickError = await next.click({ timeout: 2000 }).then(() => null).catch((e) => e.message.split("\n")[0]);
        const moved = await host.page.waitForFunction((p) => document.querySelector("main")?.dataset.phase !== p, phase, { timeout: 5000 }).then(() => true).catch(() => false);
        if (ending) usedEndNow++;
        else usedNext++;
        if (!moved) {
          const still = await host.page.$("[data-host=next]");
          check(false, `the host's ${ending ? "End now" : "Next"} button didn't move on from "${phase}" (${clickError ? `click failed: ${clickError}` : "click went through"}; button ${still ? "still showing" : "gone"})`);
        }
      }
    }
    await sleep(250);
  }

  check(last === "game_over", `the game reached the results screen (${screens.length} screens)`);
  check(usedNext > 0, `the host's Next button moved the game on (${usedNext} times)`);
  check(usedEndNow > 0, `the host's End now button ended a question (${usedEndNow} times)`);
  check(kickedBot, "a bot was removed mid-game");
  if (stream) {
    check(stream.screens >= screens.length - 2, `the stream view followed the game (${stream.screens} of ${screens.length} screens)`);
    check(!stream.spoilers.length, `the stream view never showed anyone's pick${stream.spoilers.length ? ": " + stream.spoilers.slice(0, 4).join("; ") : ""}`);
    check(stream.hostShowedOwnPick, "the spoiler check works: the host's own tab showed their pick at least once");
    check(!stream.buttons, `the stream view has nothing to tap${stream.buttons ? ` (${stream.buttons})` : ""}`);
  }
  if (!kickedPhone) warn(`didn't get to remove ${DEVICES.find((d) => d.kickMe).name}: they were never on the host's scoreboard with a remove button`);

  if (last === "game_over" && flagged) {
    // Players flagged questions, so the host's results screen should list them.
    const list = await host.page.waitForSelector("[data-host=copy-flags]", { timeout: 3000 }).catch(() => null);
    check(!!list, `players flagged questions (${flagged} taps), and the host's results screen lists them`);
  }
  if (last === "game_over") {
    await host.page.click("[data-host=play-again]").catch(() => {});
    const lobby = await host.page.waitForSelector('main[data-phase="lobby"]', { timeout: 5000 }).catch(() => null);
    check(!!lobby, "Play again takes everyone back to the lobby");
  }
  for (const dev of devices) await dev.page.context().close();
  return screens;
}

/** Checks that hold for any screen, whatever the round. */
async function screenChecks(devices, phase, { check, warn, shot, tag }) {
  await Promise.all(
    devices.map(async (dev) => {
      const shown = await dev.page.waitForSelector(`main[data-phase="${phase}"]`, { timeout: 4000 }).catch(() => null);
      if (!shown) return;
      await sleep(400); // let animations settle
      const key = `${tag}${phase}-${dev.name}`;
      if (dev.role === "stream") {
        dev.screens++;
        // A stream can't be scrolled, so everything has to fit in the window.
        const [h, vh] = await dev.page.evaluate(() => [document.documentElement.scrollHeight, window.innerHeight]);
        if (h > vh + 2) warn(`${dev.label}: "${phase}" is ${h - vh}px taller than the window, so viewers miss the bottom`);
        const tappable = await dev.page.$$eval("[data-play]:not([disabled]), [data-host]", (els) => els.length);
        if (tappable) dev.buttons = `${tappable} on "${phase}"`;
      }
      if (!shot.has(key)) {
        shot.add(key);
        await dev.page.screenshot({ path: path.join(OUT, `${key}.png`) }).catch(() => {});
      }
      if (dev.role !== "phone") return;
      const y = await dev.page.evaluate(() => window.scrollY);
      check(y === 0, `${dev.label}: "${phase}" starts at the top of the page`, { quietPass: true });
      // A page wider than the phone makes it zoom out, and taps land in the wrong place.
      const [pageWidth, screenWidth] = await dev.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      check(pageWidth <= screenWidth + 1, `${dev.label}: "${phase}" fits the screen's width${pageWidth > screenWidth + 1 ? ` (page is ${pageWidth}px wide)` : ""}`, { quietPass: true });
      // Every button a player can tap must not be covered by anything else.
      const problems = await dev.page.evaluate(() => {
        const out = { covered: [], offscreen: [] };
        for (const el of document.querySelectorAll("[data-play]:not([disabled])")) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const name = `${el.dataset.play} "${el.textContent.trim().slice(0, 30)}"`;
          if (r.bottom > window.innerHeight || r.top < 0) {
            out.offscreen.push(name);
            continue;
          }
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (hit && !el.contains(hit)) out.covered.push(`${name} (under ${hit.tagName.toLowerCase()}${hit.getAttribute("aria-label") ? ` "${hit.getAttribute("aria-label")}"` : ""})`);
        }
        return out;
      });
      check(!problems.covered.length, `${dev.label}: nothing covers the buttons on "${phase}"${problems.covered.length ? ": " + problems.covered.join(", ") : ""}`, { quietPass: true });
      if (problems.offscreen.length) warn(`${dev.label}: on "${phase}", ${problems.offscreen.length} button(s) need scrolling to reach: ${problems.offscreen.slice(0, 4).join(", ")}`);
    })
  );
}

function writeContactSheet(screensByGame) {
  const files = fs.readdirSync(OUT).filter((f) => f.endsWith(".png"));
  const rows = [];
  screensByGame.forEach((screens, gi) => {
    const tag = GAMES > 1 ? `g${gi + 1}-` : "";
    for (const phase of [...new Set(screens)]) {
      const cells = [...DEVICES.map((d) => d.name), "Stream"].map((n) => `${tag}${phase}-${n}.png`)
        .map((f) => (files.includes(f) ? `<a href="${f}"><img src="${f}" loading="lazy"></a>` : `<div class="none">not shown</div>`))
        .join("");
      rows.push(`<h2>${GAMES > 1 ? `Game ${gi + 1}: ` : ""}${phase}</h2><div class="row">${cells}</div>`);
    }
  });
  const head = DEVICES.map((d) => `<span>${d.name} · ${d.viewport.width}×${d.viewport.height}</span>`).join("") + "<span>Stream view · 1920×1080</span>";
  fs.writeFileSync(
    path.join(OUT, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Playtest screens</title><style>
body{font:14px system-ui;background:#111;color:#eee;margin:20px}h2{font-size:14px;color:#fc6;margin:24px 0 8px}
.row{display:flex;gap:12px;align-items:flex-start}.row img{height:420px;border:1px solid #333;border-radius:6px}
.none{width:200px;height:100px;display:grid;place-items:center;color:#666;border:1px dashed #333}
.head{display:flex;gap:24px;color:#aaa}pre{background:#000;padding:12px;white-space:pre-wrap}</style>
<h1>Playtest screens</h1><div class="head">${head}</div><pre>${fs.readFileSync(path.join(OUT, "report.txt"), "utf8").replace(/</g, "&lt;")}</pre>${rows.join("\n")}`
  );
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  const warnings = [];
  const report = {
    errors: [],
    check: (ok, what, { quietPass = false } = {}) => {
      if (!ok || !quietPass) results.push(`${ok ? "PASS" : "FAIL"}  ${what}`);
      if (!ok) console.log(`FAIL  ${what}`);
    },
    warn: (what) => warnings.push(`NOTE  ${what}`),
  };
  const server = await startServer();
  const browser = await chromium.launch({ headless: !HEADED });
  console.log(`Playtesting against ${server.url} with ${DEVICES.length} devices and ${BOTS} bots...`);
  const t0 = Date.now();
  const screensByGame = [];
  for (let g = 1; g <= GAMES; g++) {
    try {
      screensByGame.push(await playGame(browser, server.url, g, report));
    } catch (err) {
      report.check(false, `game ${g} crashed the playtest: ${err.message.split("\n")[0]}`);
      screensByGame.push([]);
    }
  }
  report.check(!report.errors.length, `no browser errors${report.errors.length ? ":\n      " + [...new Set(report.errors)].slice(0, 8).join("\n      ") : ""}`);
  await browser.close();
  await server.close();

  const failed = results.filter((r) => r.startsWith("FAIL")).length;
  const summary = [
    `Playtest: ${GAMES} game(s) in ${Math.round((Date.now() - t0) / 1000)}s`,
    `Screens: ${screensByGame.map((s) => s.join(" > ")).join("\n         ")}`,
    "",
    ...results,
    ...(warnings.length ? ["", ...[...new Set(warnings)]] : []),
    "",
    failed ? `${failed} check(s) FAILED` : "All checks passed",
  ].join("\n");
  fs.writeFileSync(path.join(OUT, "report.txt"), summary + "\n");
  writeContactSheet(screensByGame);
  console.log("\n" + summary);
  console.log(`\nScreenshots: ${path.relative(process.cwd(), path.join(OUT, "index.html"))}`);
  process.exit(failed ? 1 : 0);
})();
