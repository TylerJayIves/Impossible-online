const { Pool } = require("pg");

/**
 * Postgres is optional. If DATABASE_URL is set, questions from the
 * `questions` and `grid_questions` tables are merged with the built-in bank.
 * Without it, the game runs entirely on the built-in questions in ./data.
 */
let pool = null;

if (process.env.DATABASE_URL) {
  const url = process.env.DATABASE_URL;
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const ssl =
    process.env.PGSSL === "false" || (isLocal && process.env.PGSSL !== "true")
      ? false
      : { rejectUnauthorized: false };
  pool = new Pool({ connectionString: url, ssl, connectionTimeoutMillis: 5000 });
  pool.on("error", (err) => console.error("Postgres pool error:", err.message));
}

module.exports = { pool };
