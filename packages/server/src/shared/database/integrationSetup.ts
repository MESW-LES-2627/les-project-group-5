import { TEST_DATABASE_URL, createTestPool, recreateDatabase } from './testDatabase';

/**
 * Vitest runs this once, before the integration tests (globalSetup in vitest.config.ts).
 * It gives them a database with every migration applied, so they test the same tables as production.
 * Without TEST_DATABASE_URL it does nothing: the integration tests are then skipped.
 */
export default async function setup(): Promise<void> {
  if (!TEST_DATABASE_URL) return;
  const pool = createTestPool();
  try {
    await recreateDatabase(pool);
  } finally {
    await pool.end();
  }
}
