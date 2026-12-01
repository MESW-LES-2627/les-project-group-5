import type pg from 'pg';
import type {
  AttemptOutcome,
  ExerciseProgress,
  ExerciseProgressRepository,
  ExerciseProgressStatus,
} from './ExerciseProgressRepository';

interface ExerciseProgressRow {
  exercise_id: string;
  status: ExerciseProgressStatus;
  attempts: number;
  attempts_in_round: number;
  best_attempts: number | null;
}

/** Stores exercise results in the existing exercise_progress table. */
export class PostgresExerciseProgressRepository implements ExerciseProgressRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listForUser(userId: string): Promise<readonly ExerciseProgress[]> {
    const result = await this.pool.query<ExerciseProgressRow>(
      `SELECT exercise_id, status, attempts, attempts_in_round, best_attempts
       FROM exercise_progress
       WHERE user_id = $1`,
      [userId],
    );
    return result.rows.map(toExerciseProgress);
  }

  async recordAttempt(
    userId: string,
    exerciseId: string,
    outcome: AttemptOutcome,
  ): Promise<ExerciseProgress | null> {
    const result = await this.pool.query<ExerciseProgressRow>(
      `INSERT INTO exercise_progress (
         user_id, exercise_id, status, attempts, attempts_in_round, best_attempts
       )
       VALUES (
         $1,
         $2,
         CASE WHEN $3 = 'completed' THEN 'completed' ELSE 'in-progress' END,
         1,
         1,
         CASE WHEN $3 = 'completed' THEN 1 ELSE NULL END
       )
       ON CONFLICT (user_id, exercise_id)
       DO UPDATE SET
         status = CASE
           WHEN exercise_progress.status = 'completed' THEN 'completed'
           WHEN $3 = 'completed' THEN 'completed'
           WHEN exercise_progress.attempts_in_round + 1 >= 3 THEN 'failed'
           ELSE 'in-progress'
         END,
         attempts = exercise_progress.attempts + 1,
         attempts_in_round = exercise_progress.attempts_in_round + 1,
         best_attempts = CASE
           WHEN $3 = 'completed' THEN LEAST(
             COALESCE(exercise_progress.best_attempts, exercise_progress.attempts_in_round + 1),
             exercise_progress.attempts_in_round + 1
           )
           ELSE exercise_progress.best_attempts
         END,
         updated_at = now()
       WHERE exercise_progress.status <> 'failed'
         AND (
           exercise_progress.status <> 'completed'
           OR exercise_progress.attempts_in_round < 3
         )
       RETURNING exercise_id, status, attempts, attempts_in_round, best_attempts`,
      [userId, exerciseId, outcome],
    );
    const row = result.rows[0];
    return row ? toExerciseProgress(row) : null;
  }

  async restart(userId: string, exerciseId: string): Promise<ExerciseProgress | null> {
    const result = await this.pool.query<ExerciseProgressRow>(
      `UPDATE exercise_progress
       SET status = CASE WHEN status = 'failed' THEN 'in-progress' ELSE status END,
           attempts_in_round = 0,
           updated_at = now()
       WHERE user_id = $1 AND exercise_id = $2 AND status IN ('failed', 'completed')
       RETURNING exercise_id, status, attempts, attempts_in_round, best_attempts`,
      [userId, exerciseId],
    );
    const row = result.rows[0];
    return row ? toExerciseProgress(row) : null;
  }
}

function toExerciseProgress(row: ExerciseProgressRow): ExerciseProgress {
  return {
    exerciseId: row.exercise_id,
    status: row.status,
    attempts: row.attempts,
    attemptsInRound: row.attempts_in_round,
    bestAttempts: row.best_attempts,
  };
}
