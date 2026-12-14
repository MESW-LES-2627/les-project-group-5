import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { TEST_DATABASE_URL, createTestPool } from '../../shared/database/testDatabase';
import { fakeAccountDependencies } from '../accounts/testDoubles';
import { fakeExerciseProgressService } from '../gameProgress/testDoubles';
import { fakeSettingsDependencies } from '../settings/testDoubles';
import { PostgresDatabaseStatus } from './PostgresDatabaseStatus';

/**
 * Integration test: the real route with the real PostgresDatabaseStatus, on a real Postgres.
 * (HealthController.test.ts tests the same route with a fake database instead.)
 * Only the database is real here; the other features keep their fakes, because this route doesn't use them.
 */
function appWith(pool: pg.Pool) {
  return buildApp({
    logger: false,
    database: new PostgresDatabaseStatus(pool),
    ...fakeAccountDependencies(),
    exerciseProgress: fakeExerciseProgressService(),
    ...fakeSettingsDependencies(),
  });
}

describe.skipIf(!TEST_DATABASE_URL)('GET /api/health with a real database', () => {
  let pool: pg.Pool;
  // Port 1 has no database, so every query fails at once: that's how an offline database looks to the server.
  // No password needed: it never gets as far as logging in.
  const offlinePool = new pg.Pool({ host: '127.0.0.1', port: 1, database: 'instrument_test' });

  beforeAll(() => {
    pool = createTestPool();
  });
  afterAll(async () => {
    await pool.end();
    await offlinePool.end();
  });

  it('answers database online when Postgres answers', async () => {
    const app = appWith(pool);
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', database: 'online' });
  });

  it('still answers 200, with database offline, when Postgres cannot be reached', async () => {
    const app = appWith(offlinePool);
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', database: 'offline' });
  });
});
