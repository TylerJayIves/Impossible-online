// Prints every flagged question, most-flagged first, as a checklist for a GitHub issue.
// Usage: DATABASE_URL=... npm run flags            (everything)
//        DATABASE_URL=... npm run flags -- --days 7 (the last week)
require("dotenv").config();
const { pool } = require("../db");
const { FlagStore, toMarkdown } = require("./flags");

async function main() {
  if (!pool) throw new Error("Set DATABASE_URL first (in Render: your database's External Database URL).");
  const store = new FlagStore(pool);
  if (!(await store.init({ quiet: true }))) throw new Error("Couldn't reach the database.");
  const i = process.argv.indexOf("--days");
  const days = i > -1 ? Number(process.argv[i + 1]) : 0;
  const list = await store.report({ since: days > 0 ? new Date(Date.now() - days * 86400000) : null });
  if (!list.length) console.log(days ? `No questions flagged in the last ${days} days.` : "No questions have been flagged yet.");
  else console.log(`${list.length} flagged question(s):\n\n${toMarkdown(list)}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool?.end());
