import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

/**
 * Helpers for the integration tests (files ending in .integration.test.ts), which run the real SQL
 * on a real, throwaway Postgres. See "Testing" in docs/developer-guide.md.
 * Only tests use this file: the app itself never does.
 */

/** The test database, or undefined when it is not set: then every integration test is skipped. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const MIGRATIONS_FOLDER = new URL('../../../migrations/', import.meta.url);

/** A small pool for the test database. Close it with pool.end() in afterAll. */
export function createTestPool(): pg.Pool {
  if (!TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set.');
  refuseIfNotATestDatabase(TEST_DATABASE_URL);
  return new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
}

/**
 * Deletes every table and runs all the migrations again, in number order, as on a brand-new database.
 * Returns the names of the migrations it ran. Fails on the first migration with an SQL error.
 */
export async function recreateDatabase(pool: pg.Pool): Promise<string[]> {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  // Sorting by name puts 001 before 002, the same order as scripts/migrate.sh.
  const names = (await readdir(MIGRATIONS_FOLDER)).filter((name) => name.endsWith('.sql')).sort();
  for (const name of names) {
    const sql = await readFile(new URL(name, MIGRATIONS_FOLDER), 'utf8');
    await runInTransaction(pool, name, sql);
  }
  return names;
}

/** Empties every table, so each test starts from clean tables. Call it in beforeEach. */
export async function emptyAllTables(pool: pg.Pool): Promise<void> {
  // Postgres lists the tables and builds the TRUNCATE itself, so a new table from a new migration is emptied too,
  // with no list to update here. format('%I') quotes each table name safely, and no SQL is built in JavaScript.
  // CASCADE: tables point at each other (sessions → users), so they must be emptied together.
  await pool.query(`
    DO $$
    DECLARE tables text;
    BEGIN
      SELECT string_agg(format('%I', tablename), ', ') INTO tables FROM pg_tables WHERE schemaname = 'public';
      IF tables IS NOT NULL THEN
        EXECUTE 'TRUNCATE ' || tables || ' RESTART IDENTITY CASCADE';
      END IF;
    END $$;
  `);
}

/** Runs one migration file: either all of it is applied, or none of it. */
async function runInTransaction(pool: pg.Pool, name: string, sql: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw new Error(`Migration ${name} failed: ${(error as Error).message}`);
  } finally {
    client.release();
  }
}

/**
 * The tests delete every table. If TEST_DATABASE_URL pointed at Supabase or at your local "instrument" database
 * by mistake, all that data would be lost, so we only accept a database whose name ends in "_test".
 */
function refuseIfNotATestDatabase(url: string): void {
  const databaseName = new URL(url).pathname.slice(1);
  if (!databaseName.endsWith('_test')) {
    throw new Error(`TEST_DATABASE_URL must point at a database whose name ends in "_test" (got "${databaseName}").`);
  }
}
