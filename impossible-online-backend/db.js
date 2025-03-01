const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL, // Ensure this is set in your .env file
});

async function getRandomQuestion() {
  try {
    const result = await pool.query(
      "SELECT * FROM questions ORDER BY RANDOM() LIMIT 1"
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error fetching question:", err);
    return null;
  }
}

async function getGridQuestion() {
  try {
    const result = await pool.query(
      "SELECT * FROM grid_questions ORDER BY RANDOM() LIMIT 1"
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error fetching grid question:", err);
    return null;
  }
}

module.exports = { pool, getRandomQuestion, getGridQuestion };
