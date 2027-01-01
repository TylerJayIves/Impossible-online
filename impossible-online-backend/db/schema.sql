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
  question TEXT NOT NULL,             -- first half, shown while hunting impossibles: 'Which term used in the game of chess…'
  question_reveal TEXT,               -- second half, revealed afterwards: '…refers to one piece attacking two pieces at once?'
  correct_answer TEXT,                -- must match one of the possible (non-impossible) answers exactly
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
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS question_reveal TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS correct_answer TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_1 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_2 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_3 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_4 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_5 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_6 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_7 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_8 TEXT;
ALTER TABLE grid_questions ADD COLUMN IF NOT EXISTS impossible_reason_9 TEXT;

-- Questions players flagged at the reveal. The server creates this table by
-- itself on start (see db/flags.js); it's here for reference.
CREATE TABLE IF NOT EXISTS question_flags (
  id BIGSERIAL PRIMARY KEY,
  flagged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  game_id TEXT NOT NULL,
  room_code TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  kind TEXT NOT NULL,
  question_id TEXT NOT NULL,
  question_text TEXT NOT NULL,
  answer TEXT,
  impossible TEXT[] NOT NULL DEFAULT '{}',
  UNIQUE (game_id, question_id, player_id)
);
