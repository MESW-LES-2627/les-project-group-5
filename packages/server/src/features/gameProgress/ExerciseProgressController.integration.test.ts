import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildIntegrationApp, signUpAndLogIn } from '../../integrationTestApp';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';

// Integration tests: the real game progress routes, ExerciseProgressService and PostgresExerciseProgressRepository
// on a real Postgres. Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

describe.skipIf(!TEST_DATABASE_URL)('game progress routes with a real database', () => {
  let pool: pg.Pool;
  let setup: ReturnType<typeof buildIntegrationApp>;
  let ana: string;

  beforeAll(() => {
    pool = createTestPool();
    setup = buildIntegrationApp(pool);
  });
  beforeEach(async () => {
    await emptyAllTables(pool);
    ana = await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');
  });
  afterAll(async () => {
    await setup.app.close();
    await pool.end();
  });

  function listProgress(token: string | undefined) {
    return setup.app.inject({ method: 'GET', url: '/api/game-progress', cookies: token ? { session: token } : {} });
  }

  function attempt(token: string | undefined, exerciseId: string, outcome: 'completed' | 'failed') {
    return setup.app.inject({
      method: 'POST',
      url: `/api/game-progress/${exerciseId}/attempts`,
      cookies: token ? { session: token } : {},
      payload: { outcome },
    });
  }

  function restart(token: string, exerciseId: string) {
    return setup.app.inject({ method: 'POST', url: `/api/game-progress/${exerciseId}/restart`, cookies: { session: token } });
  }

  describe('GET /api/game-progress', () => {
    it('answers an empty list for a new account', async () => {
      const response = await listProgress(ana);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ results: [] });
    });

    it('answers 401 when nobody is logged in', async () => {
      expect((await listProgress(undefined)).statusCode).toBe(401);
    });
  });

  describe('POST /api/game-progress/:exerciseId/attempts', () => {
    it('saves a completed exercise, and the list shows it', async () => {
      const response = await attempt(ana, '1', 'completed');

      expect(response.statusCode).toBe(200);
      const expected = { exerciseId: '1', status: 'completed', attempts: 1, attemptsInRound: 1, bestAttempts: 1 };
      expect(response.json()).toEqual(expected);
      expect((await listProgress(ana)).json()).toEqual({ results: [expected] });
    });

    it('marks the exercise failed after 3 failed attempts, and refuses a 4th', async () => {
      for (let tries = 0; tries < 3; tries++) await attempt(ana, '2', 'failed');

      expect((await listProgress(ana)).json().results[0]).toMatchObject({ status: 'failed', attempts: 3 });
      const fourth = await attempt(ana, '2', 'failed');
      expect(fourth.statusCode).toBe(409);
      expect(fourth.json()).toEqual({ error: 'exercise-not-active' });
    });

    it('answers 404 for an exercise that does not exist', async () => {
      const response = await attempt(ana, '99', 'completed');
      expect(response.statusCode).toBe(404);
    });

    it('answers 401 when nobody is logged in, and saves nothing', async () => {
      const response = await attempt(undefined, '1', 'completed');

      expect(response.statusCode).toBe(401);
      const rows = await pool.query('SELECT 1 FROM exercise_progress');
      expect(rows.rowCount).toBe(0);
    });
  });

  describe('POST /api/game-progress/:exerciseId/restart', () => {
    it('lets a failed exercise be played again, keeping the total attempts', async () => {
      for (let tries = 0; tries < 3; tries++) await attempt(ana, '1', 'failed');

      const response = await restart(ana, '1');

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: 'in-progress', attempts: 3, attemptsInRound: 0 });
      expect((await attempt(ana, '1', 'completed')).statusCode).toBe(200);
    });

    it('answers 409 for an exercise that was never played', async () => {
      const response = await restart(ana, '1');

      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: 'exercise-not-restartable' });
    });
  });

  it("keeps each account's progress apart (US-E2-05)", async () => {
    const bea = await signUpAndLogIn(setup.app, setup.emails, 'bea@example.com');

    await attempt(ana, '1', 'completed');

    expect((await listProgress(bea)).json()).toEqual({ results: [] });
  });
});
