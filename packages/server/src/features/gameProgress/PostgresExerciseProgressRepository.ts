import type pg from 'pg';
import type {
  ExerciseProgress,
  ExerciseProgressRepository,
  ExerciseProgressTransition,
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

  async updateForExercise(
    userId: string,
    exerciseId: string,
    transition: ExerciseProgressTransition,
  ): Promise<ExerciseProgress | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Lock the key even when no row exists yet; SELECT FOR UPDATE cannot lock an absent row.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${userId}:${exerciseId}`]);
      const result = await client.query<ExerciseProgressRow>(
        `SELECT exercise_id, status, attempts, attempts_in_round, best_attempts
         FROM exercise_progress
         WHERE user_id = $1 AND exercise_id = $2
         FOR UPDATE`,
        [userId, exerciseId],
      );
      const current = result.rows[0] ? toExerciseProgress(result.rows[0]) : null;
      const updated = transition(current);

      if (updated) {
        await client.query(
          `INSERT INTO exercise_progress (
             user_id, exercise_id, status, attempts, attempts_in_round, best_attempts
           )
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id, exercise_id)
           DO UPDATE SET
             status = EXCLUDED.status,
             attempts = EXCLUDED.attempts,
             attempts_in_round = EXCLUDED.attempts_in_round,
             best_attempts = EXCLUDED.best_attempts,
             updated_at = now()`,
          [
            userId,
            exerciseId,
            updated.status,
            updated.attempts,
            updated.attemptsInRound,
            updated.bestAttempts,
          ],
        );
      }

      await client.query('COMMIT');
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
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
