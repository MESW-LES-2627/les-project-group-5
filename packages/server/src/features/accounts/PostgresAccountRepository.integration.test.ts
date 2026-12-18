import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';
import { PostgresAccountRepository } from './PostgresAccountRepository';

// Integration tests: every method of PostgresAccountRepository, with its real SQL on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

const HOUR_MS = 60 * 60 * 1000;
const now = new Date('2026-12-01T12:00:00Z');
const inOneHour = new Date(now.getTime() + HOUR_MS);
const oneHourAgo = new Date(now.getTime() - HOUR_MS);

describe.skipIf(!TEST_DATABASE_URL)('PostgresAccountRepository', () => {
  let pool: pg.Pool;
  let accounts: PostgresAccountRepository;

  beforeAll(() => {
    pool = createTestPool();
    accounts = new PostgresAccountRepository(pool);
  });
  beforeEach(() => emptyAllTables(pool));
  afterAll(() => pool.end());

  /** An unconfirmed account whose confirmation token hash is "confirm-<email>". */
  function createAccount(email: string, confirmationExpiresAt = inOneHour) {
    return accounts.createUnconfirmed({
      email,
      passwordHash: 'old-hash',
      confirmationTokenHash: `confirm-${email}`,
      confirmationExpiresAt,
    });
  }

  async function userRow(email: string) {
    const result = await pool.query('SELECT id, password_hash, email_confirmed_at FROM users WHERE email = $1', [email]);
    return result.rows[0];
  }

  describe('createUnconfirmed', () => {
    it('saves the account and its confirmation token together', async () => {
      expect(await createAccount('ana@example.com')).toBe(true);

      const user = await userRow('ana@example.com');
      expect(user.email_confirmed_at).toBeNull();
      expect(await accounts.findConfirmationToken('confirm-ana@example.com')).toEqual({
        userId: user.id,
        expiresAt: inOneHour,
      });
    });

    it('returns false and saves nothing for an email that already has an account', async () => {
      await createAccount('ana@example.com');

      const created = await accounts.createUnconfirmed({
        email: 'ana@example.com',
        passwordHash: 'other',
        confirmationTokenHash: 'other-token',
        confirmationExpiresAt: inOneHour,
      });

      expect(created).toBe(false);
      expect(await accounts.findConfirmationToken('other-token')).toBeNull();
    });
  });

  describe('findConfirmationToken', () => {
    it('returns null for a token that does not exist', async () => {
      expect(await accounts.findConfirmationToken('missing')).toBeNull();
    });
  });

  describe('confirmEmail', () => {
    it('confirms the account and deletes the token, so the link works only once', async () => {
      await createAccount('ana@example.com');

      expect(await accounts.confirmEmail('confirm-ana@example.com', now)).toBe(true);
      expect(await accounts.confirmEmail('confirm-ana@example.com', now)).toBe(false);

      expect((await userRow('ana@example.com')).email_confirmed_at).toEqual(now);
      expect(await accounts.findConfirmationToken('confirm-ana@example.com')).toBeNull();
    });
  });

  describe('replaceConfirmationToken', () => {
    function replace(email: string, replaceIfExpiresBy: Date) {
      return accounts.replaceConfirmationToken({ email, tokenHash: 'new-token', expiresAt: inOneHour, replaceIfExpiresBy });
    }

    it('replaces an old enough token, so the old link stops working', async () => {
      await createAccount('ana@example.com', oneHourAgo);

      expect(await replace('ana@example.com', now)).toBe(true);
      expect(await accounts.findConfirmationToken('confirm-ana@example.com')).toBeNull();
      expect(await accounts.findConfirmationToken('new-token')).not.toBeNull();
    });

    it('keeps a token that is too recent', async () => {
      await createAccount('ana@example.com', inOneHour);

      expect(await replace('ana@example.com', now)).toBe(false);
      expect(await accounts.findConfirmationToken('confirm-ana@example.com')).not.toBeNull();
    });

    it('does nothing for a confirmed account or an unknown email', async () => {
      await createAccount('ana@example.com', oneHourAgo);
      await accounts.confirmEmail('confirm-ana@example.com', now);

      expect(await replace('ana@example.com', now)).toBe(false);
      expect(await replace('nobody@example.com', now)).toBe(false);
    });
  });

  describe('replacePasswordResetToken', () => {
    function replace(email: string, tokenHash: string, createdAt: Date) {
      return accounts.replacePasswordResetToken({
        email,
        tokenHash,
        expiresAt: new Date(createdAt.getTime() + HOUR_MS),
        createdAt,
        replaceIfCreatedAtOrBefore: new Date(createdAt.getTime() - 60 * 1000),
      });
    }

    it('saves a token for an existing account, confirmed or not', async () => {
      await createAccount('ana@example.com');
      expect(await replace('ana@example.com', 'reset-1', now)).toBe(true);
    });

    it('keeps the first token when asked again within a minute, and replaces it after', async () => {
      await createAccount('ana@example.com');
      await replace('ana@example.com', 'reset-1', now);

      expect(await replace('ana@example.com', 'reset-2', new Date(now.getTime() + 30 * 1000))).toBe(false);
      expect(await replace('ana@example.com', 'reset-3', new Date(now.getTime() + 2 * 60 * 1000))).toBe(true);
      const tokens = await pool.query('SELECT token_hash FROM password_reset_tokens');
      expect(tokens.rows).toEqual([{ token_hash: 'reset-3' }]);
    });

    it('returns false for an email with no account', async () => {
      expect(await replace('nobody@example.com', 'reset-1', now)).toBe(false);
    });
  });

  describe('completePasswordReset', () => {
    it('changes the password, confirms the email and ends every session and failed attempt of the account', async () => {
      await createAccount('ana@example.com');
      const { id } = await userRow('ana@example.com');
      await accounts.replacePasswordResetToken({
        email: 'ana@example.com',
        tokenHash: 'reset',
        expiresAt: inOneHour,
        createdAt: now,
        replaceIfCreatedAtOrBefore: now,
      });
      await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', ['s', id, inOneHour]);
      await pool.query("INSERT INTO login_attempts (email, ip_address, attempted_at) VALUES ('ana@example.com', '127.0.0.1', $1)", [now]);

      expect(await accounts.completePasswordReset({ tokenHash: 'reset', passwordHash: 'new-hash', changedAt: now })).toBe(true);

      const user = await userRow('ana@example.com');
      expect(user.password_hash).toBe('new-hash');
      expect(user.email_confirmed_at).toEqual(now);
      const left = await pool.query(`SELECT
        (SELECT count(*) FROM password_reset_tokens)::int AS reset_tokens,
        (SELECT count(*) FROM email_confirmation_tokens)::int AS confirmation_tokens,
        (SELECT count(*) FROM sessions)::int AS sessions,
        (SELECT count(*) FROM login_attempts)::int AS login_attempts`);
      expect(left.rows[0]).toEqual({ reset_tokens: 0, confirmation_tokens: 0, sessions: 0, login_attempts: 0 });
    });

    it('returns false, and changes nothing, for an expired or unknown token', async () => {
      await createAccount('ana@example.com');
      await accounts.replacePasswordResetToken({
        email: 'ana@example.com',
        tokenHash: 'reset',
        expiresAt: oneHourAgo,
        createdAt: now,
        replaceIfCreatedAtOrBefore: now,
      });

      expect(await accounts.completePasswordReset({ tokenHash: 'reset', passwordHash: 'new-hash', changedAt: now })).toBe(false);
      expect(await accounts.completePasswordReset({ tokenHash: 'missing', passwordHash: 'new-hash', changedAt: now })).toBe(false);
      expect((await userRow('ana@example.com')).password_hash).toBe('old-hash');
    });
  });
});
