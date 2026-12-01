-- Keep the smallest number of attempts used by any successful exercise run.
ALTER TABLE exercise_progress
  ADD COLUMN best_attempts smallint
    CHECK (best_attempts BETWEEN 1 AND 3);

-- Existing completed results already store the attempts used in their successful round.
UPDATE exercise_progress
SET best_attempts = attempts_in_round
WHERE status = 'completed' AND attempts_in_round BETWEEN 1 AND 3;
