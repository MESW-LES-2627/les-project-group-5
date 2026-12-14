import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';
import { PostgresAccountRepository } from './PostgresAccountRepository';
import { PostgresSessionRepository } from './PostgresSessionRepository';

// Integration tests: every method of PostgresSessionRepository, with its real SQL on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

const MINUTE_MS = 60 * 1000;
const now = new Date('2026-12-01T12:00:00Z');
const minutesFromNow = (minutes: number) => new Date(now.getTime() + minutes * MINUTE_MS);

describe.skipIf(!TEST_DATABASE_URL)('PostgresSessionRepository', () => {
  let pool: pg.Pool;
  let sessions: PostgresSessionRepository;
  let userId: string;

  beforeAll(() => {
    pool = createTestPool();
    sessions = new PostgresSessionRepository(pool);
  });
  // Every test starts with one confirmed account, ana@example.com.
  beforeEach(async () => {
    await emptyAllTables(pool);
    const accounts = new PostgresAccountRepository(pool);
    await accounts.createUnconfirmed({
      email: 'ana@example.com',
      passwordHash: 'hash',
      confirmationTokenHash: 'confirm',
      confirmationExpiresAt: minutesFromNow(60),
    });
    await accounts.confirmEmail('confirm', now);
    userId = (await pool.query<{ id: string }>('SELECT id FROM users')).rows[0].id;
  });
  afterAll(() => pool.end());

  describe('findAccountForLogin', () => {
    it('returns the id, password hash and whether the email is confirmed', async () => {
      expect(await sessions.findAccountForLogin('ana@example.com')).toEqual({
        userId,
        passwordHash: 'hash',
        emailConfirmed: true,
      });
    });

    it('returns null for an email with no account', async () => {
      expect(await sessions.findAccountForLogin('nobody@example.com')).toBeNull();
    });
  });

  describe('login attempts', () => {
    it('records failed attempts and returns the newest first, up to the limit', async () => {
      for (const minute of [1, 2, 3]) await sessions.recordFailedLogin('ana@example.com', '10.0.0.1', minutesFromNow(minute));

      expect(await sessions.findRecentLoginAttempts('ana@example.com', '10.0.0.1', 2)).toEqual([
        minutesFromNow(3), minutesFromNow(2),
      ]);
    });

    it('keeps attempts apart by email and by IP address', async () => {
      await sessions.recordFailedLogin('ana@example.com', '10.0.0.1', now);
      await sessions.recordFailedLogin('ana@example.com', '10.0.0.2', now);
      await sessions.recordFailedLogin('bea@example.com', '10.0.0.1', now);

      expect(await sessions.findRecentLoginAttempts('ana@example.com', '10.0.0.1', 5)).toHaveLength(1);
    });

    it('stores IPv6 addresses too', async () => {
      await sessions.recordFailedLogin('ana@example.com', '::1', now);
      expect(await sessions.findRecentLoginAttempts('ana@example.com', '::1', 5)).toEqual([now]);
    });

    it('clears the attempts of one email and IP only', async () => {
      await sessions.recordFailedLogin('ana@example.com', '10.0.0.1', now);
      await sessions.recordFailedLogin('ana@example.com', '10.0.0.2', now);

      await sessions.clearLoginAttempts('ana@example.com', '10.0.0.1');

      expect(await sessions.findRecentLoginAttempts('ana@example.com', '10.0.0.1', 5)).toEqual([]);
      expect(await sessions.findRecentLoginAttempts('ana@example.com', '10.0.0.2', 5)).toHaveLength(1);
    });
  });

  describe('sessions', () => {
    it('finds the user of a session that has not expired', async () => {
      await sessions.createSession(userId, 'laptop', minutesFromNow(10));

      expect(await sessions.findSessionUser('laptop', now)).toEqual({ userId, email: 'ana@example.com' });
    });

    it('returns null for an unknown or expired session', async () => {
      await sessions.createSession(userId, 'old', minutesFromNow(-1));

      expect(await sessions.findSessionUser('old', now)).toBeNull();
      expect(await sessions.findSessionUser('missing', now)).toBeNull();
    });

    it('deletes one session only, so other devices stay logged in', async () => {
      await sessions.createSession(userId, 'laptop', minutesFromNow(10));
      await sessions.createSession(userId, 'phone', minutesFromNow(10));

      await sessions.deleteSession('laptop');

      expect(await sessions.findSessionUser('laptop', now)).toBeNull();
      expect(await sessions.findSessionUser('phone', now)).not.toBeNull();
    });

    it('deletes only the sessions that expired', async () => {
      await sessions.createSession(userId, 'old', minutesFromNow(-1));
      await sessions.createSession(userId, 'current', minutesFromNow(10));

      await sessions.deleteExpiredSessions(now);

      const left = await pool.query('SELECT token_hash FROM sessions');
      expect(left.rows).toEqual([{ token_hash: 'current' }]);
    });
  });
});
