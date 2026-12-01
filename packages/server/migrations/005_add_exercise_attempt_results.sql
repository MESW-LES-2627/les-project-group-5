-- Store each player's completion state and attempts for the exercise game.
-- IF NOT EXISTS also supports local databases that ran the earlier split migrations.
ALTER TABLE exercise_progress
  DROP COLUMN IF EXISTS best_stars,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'in-progress'
    CHECK (status IN ('in-progress', 'completed', 'failed')),
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0
    CHECK (attempts >= 0),
  ADD COLUMN IF NOT EXISTS attempts_in_round smallint NOT NULL DEFAULT 0
    CHECK (attempts_in_round BETWEEN 0 AND 3),
  ADD COLUMN IF NOT EXISTS best_attempts smallint
    CHECK (best_attempts BETWEEN 1 AND 3);
