-- Store each player's completion state and attempts for the exercise game.
ALTER TABLE exercise_progress
  ADD COLUMN status text NOT NULL DEFAULT 'in-progress'
    CHECK (status IN ('in-progress', 'completed', 'failed')),
  ADD COLUMN attempts integer NOT NULL DEFAULT 0
    CHECK (attempts >= 0),
  ADD COLUMN attempts_in_round smallint NOT NULL DEFAULT 0
    CHECK (attempts_in_round BETWEEN 0 AND 3);

-- Preserve exercises that were already marked as complete with a star result.
UPDATE exercise_progress
SET status = 'completed'
WHERE best_stars IS NOT NULL;
