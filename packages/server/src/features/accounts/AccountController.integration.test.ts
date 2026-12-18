import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_PASSWORD, buildIntegrationApp, sessionCookieOf, tokenFromLastEmail } from '../../integrationTestApp';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';

// Integration tests: the real account routes, services and PostgresAccountRepository on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

// Asking for a new confirmation or reset email always takes 3 seconds on purpose (US-E2-02), so those tests need longer.
const SLOW_ROUTE_TIMEOUT_MS = 10_000;

describe.skipIf(!TEST_DATABASE_URL)('account routes with a real database', () => {
  let pool: pg.Pool;
  let setup: ReturnType<typeof buildIntegrationApp>;

  beforeAll(() => {
    pool = createTestPool();
    setup = buildIntegrationApp(pool);
  });
  beforeEach(() => emptyAllTables(pool));
  afterAll(async () => {
    await setup.app.close();
    await pool.end();
  });

  function signUp(email: string, password = TEST_PASSWORD) {
    return setup.app.inject({ method: 'POST', url: '/api/accounts', payload: { email, password } });
  }

  function confirm(token: string) {
    return setup.app.inject({ method: 'POST', url: '/api/email-confirmations', payload: { token } });
  }

  function logIn(email: string, password = TEST_PASSWORD) {
    return setup.app.inject({ method: 'POST', url: '/api/sessions', payload: { email, password } });
  }

  describe('POST /api/accounts', () => {
    it('creates an unconfirmed account and sends a confirmation link', async () => {
      const response = await signUp('Ana@Example.com ');

      expect(response.statusCode).toBe(202);
      expect(setup.emails.sent.at(-1)?.subject).toBe('Confirm your email');
      // Stored normalized, with only the password hash, and not confirmed yet.
      const users = await pool.query('SELECT email, password_hash, email_confirmed_at FROM users');
      expect(users.rows).toHaveLength(1);
      expect(users.rows[0].email).toBe('ana@example.com');
      expect(users.rows[0].password_hash).not.toContain(TEST_PASSWORD);
      expect(users.rows[0].email_confirmed_at).toBeNull();
    });

    it('answers the same for an email that is already taken, without a second account', async () => {
      await signUp('ana@example.com');
      const response = await signUp('ana@example.com');

      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ status: 'check-your-email' });
      // Only the owner of the email learns that someone tried (US-E1-01).
      expect(setup.emails.sent.at(-1)?.subject).toBe('Someone tried to sign up with your email');
      const users = await pool.query('SELECT 1 FROM users');
      expect(users.rowCount).toBe(1);
    });

    it('rejects an invalid email and a short password, and saves nothing', async () => {
      const response = await signUp('not-an-email', 'short');

      expect(response.statusCode).toBe(400);
      expect(Object.keys(response.json().errors)).toEqual(['email', 'password']);
      const users = await pool.query('SELECT 1 FROM users');
      expect(users.rowCount).toBe(0);
    });

    it('rejects a body without a password', async () => {
      const response = await setup.app.inject({ method: 'POST', url: '/api/accounts', payload: { email: 'a@example.com' } });
      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/email-confirmations', () => {
    it('confirms the email with the token from the link', async () => {
      await signUp('ana@example.com');
      const response = await confirm(tokenFromLastEmail(setup.emails));

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'confirmed' });
      const users = await pool.query('SELECT email_confirmed_at FROM users');
      expect(users.rows[0].email_confirmed_at).not.toBeNull();
    });

    it('answers 410 expired for a link older than 24 hours', async () => {
      await signUp('ana@example.com');
      // Instead of waiting 24 hours, move the expiry into the past.
      await pool.query("UPDATE email_confirmation_tokens SET expires_at = now() - interval '1 minute'");

      const response = await confirm(tokenFromLastEmail(setup.emails));

      expect(response.statusCode).toBe(410);
      expect(response.json()).toEqual({ status: 'expired' });
    });

    it('answers 400 invalid for a link that was already used', async () => {
      await signUp('ana@example.com');
      const token = tokenFromLastEmail(setup.emails);
      await confirm(token);

      const response = await confirm(token);

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ status: 'invalid' });
    });
  });

  describe('POST /api/confirmation-emails', () => {
    it('sends a new link that replaces the old one', { timeout: SLOW_ROUTE_TIMEOUT_MS }, async () => {
      await signUp('ana@example.com');
      const oldToken = tokenFromLastEmail(setup.emails);
      // The first link was sent "more than a minute ago", so a new one may be sent (US-E1-03).
      await pool.query("UPDATE email_confirmation_tokens SET expires_at = expires_at - interval '2 minutes'");

      const response = await setup.app.inject({
        method: 'POST',
        url: '/api/confirmation-emails',
        payload: { email: 'ana@example.com' },
      });

      expect(response.statusCode).toBe(202);
      const newToken = tokenFromLastEmail(setup.emails);
      expect(newToken).not.toBe(oldToken);
      expect((await confirm(oldToken)).statusCode).toBe(400);
      expect((await confirm(newToken)).statusCode).toBe(200);
    });

    it('sends no second email within a minute, with the same answer', { timeout: SLOW_ROUTE_TIMEOUT_MS }, async () => {
      await signUp('ana@example.com');
      const emailsBefore = setup.emails.sent.length;

      const response = await setup.app.inject({
        method: 'POST',
        url: '/api/confirmation-emails',
        payload: { email: 'ana@example.com' },
      });

      expect(response.statusCode).toBe(202);
      expect(setup.emails.sent.length).toBe(emailsBefore);
    });

    it('rejects an invalid email', async () => {
      const response = await setup.app.inject({
        method: 'POST',
        url: '/api/confirmation-emails',
        payload: { email: 'not-an-email' },
      });
      expect(response.statusCode).toBe(400);
    });
  });

  describe('password reset', () => {
    function requestReset(email: string) {
      return setup.app.inject({ method: 'POST', url: '/api/password-reset-emails', payload: { email } });
    }

    function resetPassword(token: string, password: string) {
      return setup.app.inject({ method: 'POST', url: '/api/password-resets', payload: { token, password } });
    }

    it('changes the password with the link, and the old password stops working', { timeout: SLOW_ROUTE_TIMEOUT_MS }, async () => {
      await signUp('ana@example.com');
      await requestReset('ana@example.com');

      const response = await resetPassword(tokenFromLastEmail(setup.emails), 'a brand new password');

      expect(response.statusCode).toBe(200);
      expect((await logIn('ana@example.com', TEST_PASSWORD)).statusCode).toBe(401);
      // The reset link also proves the person owns the email, so the account is now confirmed and can log in.
      const login = await logIn('ana@example.com', 'a brand new password');
      expect(login.statusCode).toBe(200);
      expect(sessionCookieOf(login)).toBeDefined();
    });

    it('answers the same for an email with no account, and sends nothing', { timeout: SLOW_ROUTE_TIMEOUT_MS }, async () => {
      const emailsBefore = setup.emails.sent.length;
      const response = await requestReset('nobody@example.com');

      expect(response.statusCode).toBe(202);
      expect(setup.emails.sent.length).toBe(emailsBefore);
    });

    it('rejects a link that was already used', { timeout: SLOW_ROUTE_TIMEOUT_MS }, async () => {
      await signUp('ana@example.com');
      await requestReset('ana@example.com');
      const token = tokenFromLastEmail(setup.emails);
      await resetPassword(token, 'a brand new password');

      const response = await resetPassword(token, 'another new password');

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ status: 'invalid-link' });
    });

    it('rejects an expired link', { timeout: SLOW_ROUTE_TIMEOUT_MS }, async () => {
      await signUp('ana@example.com');
      await requestReset('ana@example.com');
      await pool.query("UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute'");

      const response = await resetPassword(tokenFromLastEmail(setup.emails), 'a brand new password');

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ status: 'invalid-link' });
    });
  });
});
