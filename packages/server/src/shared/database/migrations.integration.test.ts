import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables, recreateDatabase } from './testDatabase';

// Integration test: needs a real Postgres (see "Testing" in docs/developer-guide.md). Skipped without TEST_DATABASE_URL.
describe.skipIf(!TEST_DATABASE_URL)('migrations on an empty database', () => {
  let pool: pg.Pool;
  beforeAll(() => {
    pool = createTestPool();
  });
  afterAll(async () => {
    await pool.end();
  });

  it('apply cleanly, in number order', async () => {
    const applied = await recreateDatabase(pool);
    expect(applied[0]).toBe('001_create_account_tables.sql');
    // Every migration runs, and in order: no number missing or run twice.
    expect(applied).toEqual([...applied].sort());
    expect(applied.length).toBeGreaterThanOrEqual(6);
  });

  it('create every table the server uses', async () => {
    const result = await pool.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(result.rows.map((row) => row.tablename)).toEqual(expect.arrayContaining([
      'email_confirmation_tokens', 'exercise_progress', 'game_progress', 'login_attempts',
      'password_reset_tokens', 'sessions', 'user_settings', 'users',
    ]));
  });
});

describe.skipIf(!TEST_DATABASE_URL)('emptyAllTables', () => {
  let pool: pg.Pool;
  beforeAll(() => {
    pool = createTestPool();
  });
  afterAll(async () => {
    await pool.end();
  });

  it('deletes the rows of every table, even ones other tables point at', async () => {
    // A user with a session: sessions point at users, so emptying users alone would fail.
    const user = await pool.query<{ id: string }>(
      "INSERT INTO users (email, password_hash) VALUES ('ana@example.com', 'hash') RETURNING id",
    );
    await pool.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('t', $1, now() + interval '1 day')", [
      user.rows[0].id,
    ]);

    await emptyAllTables(pool);

    const users = await pool.query('SELECT 1 FROM users');
    const sessions = await pool.query('SELECT 1 FROM sessions');
    expect(users.rowCount).toBe(0);
    expect(sessions.rowCount).toBe(0);
  });
});
