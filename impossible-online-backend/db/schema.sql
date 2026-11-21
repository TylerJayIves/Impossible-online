-- Optional: questions stored here are merged with the built-in bank in ../data.

CREATE TABLE IF NOT EXISTS questions (
  id SERIAL PRIMARY KEY,
  question_text TEXT NOT NULL,
  correct_answer TEXT NOT NULL,
  wrong_answers TEXT[] NOT NULL,      -- one or more plausible-but-wrong answers
  impossible_answer TEXT NOT NULL,    -- the wrong KIND of thing: sounds right, but can never be the answer
  impossible_reason TEXT,             -- shown at the reveal, e.g. 'The Moon is a moon, not a planet.'
  hard BOOLEAN NOT NULL DEFAULT FALSE -- hard questions are preferred for the jackpot
);

CREATE TABLE IF NOT EXISTS grid_questions (
  id SERIAL PRIMARY KEY,
  question TEXT NOT NULL,             -- the category, e.g. 'Planets in our Solar System'
  answer_1 TEXT, impossible_1 BOOLEAN DEFAULT FALSE,
  answer_2 TEXT, impossible_2 BOOLEAN DEFAULT FALSE,
  answer_3 TEXT, impossible_3 BOOLEAN DEFAULT FALSE,
  answer_4 TEXT, impossible_4 BOOLEAN DEFAULT FALSE,
  answer_5 TEXT, impossible_5 BOOLEAN DEFAULT FALSE,
  answer_6 TEXT, impossible_6 BOOLEAN DEFAULT FALSE,
  answer_7 TEXT, impossible_7 BOOLEAN DEFAULT FALSE,
  answer_8 TEXT, impossible_8 BOOLEAN DEFAULT FALSE,
  answer_9 TEXT, impossible_9 BOOLEAN DEFAULT FALSE
);

ALTER TABLE questions ADD COLUMN IF NOT EXISTS hard BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS impossible_reason TEXT;
