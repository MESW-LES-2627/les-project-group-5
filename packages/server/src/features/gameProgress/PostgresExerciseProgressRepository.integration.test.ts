import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';
import type { ExerciseProgress } from './ExerciseProgressRepository';
import { PostgresExerciseProgressRepository } from './PostgresExerciseProgressRepository';

// Integration tests: every method of PostgresExerciseProgressRepository, with its real SQL on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

const COMPLETED: ExerciseProgress = { exerciseId: '1', status: 'completed', attempts: 2, attemptsInRound: 2, bestAttempts: 2 };

describe.skipIf(!TEST_DATABASE_URL)('PostgresExerciseProgressRepository', () => {
  let pool: pg.Pool;
  let progress: PostgresExerciseProgressRepository;
  let userId: string;

  beforeAll(() => {
    pool = createTestPool();
    progress = new PostgresExerciseProgressRepository(pool);
  });
  // Every test starts with one account. Progress points at an account, so it must exist.
  beforeEach(async () => {
    await emptyAllTables(pool);
    const user = await pool.query<{ id: string }>(
      "INSERT INTO users (email, password_hash) VALUES ('ana@example.com', 'hash') RETURNING id",
    );
    userId = user.rows[0].id;
  });
  afterAll(() => pool.end());

  describe('listForUser', () => {
    it('returns an empty list for an account with no progress', async () => {
      expect(await progress.listForUser(userId)).toEqual([]);
    });
  });

  describe('updateForExercise', () => {
    it('gives the transition null the first time, and saves what it returns', async () => {
      const seen: (ExerciseProgress | null)[] = [];

      const result = await progress.updateForExercise(userId, '1', (current) => {
        seen.push(current);
        return COMPLETED;
      });

      expect(seen).toEqual([null]);
      expect(result).toEqual(COMPLETED);
      expect(await progress.listForUser(userId)).toEqual([COMPLETED]);
    });

    it('gives the transition the saved row the next time, and replaces it', async () => {
      await progress.updateForExercise(userId, '1', () => COMPLETED);
      let seen: ExerciseProgress | null = null;

      await progress.updateForExercise(userId, '1', (current) => {
        seen = current;
        return { ...COMPLETED, attempts: 3, bestAttempts: 1 };
      });

      expect(seen).toEqual(COMPLETED);
      expect(await progress.listForUser(userId)).toEqual([{ ...COMPLETED, attempts: 3, bestAttempts: 1 }]);
    });

    it('saves nothing when the transition returns null', async () => {
      expect(await progress.updateForExercise(userId, '1', () => null)).toBeNull();
      expect(await progress.listForUser(userId)).toEqual([]);
    });

    it('saves nothing when the transition throws', async () => {
      const failing = progress.updateForExercise(userId, '1', () => {
        throw new Error('bug in a rule');
      });

      await expect(failing).rejects.toThrow('bug in a rule');
      expect(await progress.listForUser(userId)).toEqual([]);
    });
  });
});
