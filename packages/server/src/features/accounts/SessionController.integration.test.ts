import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_PASSWORD, buildIntegrationApp, sessionCookieOf, signUpAndLogIn } from '../../integrationTestApp';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';

// Integration tests: the real login and session routes, SessionService and PostgresSessionRepository on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

describe.skipIf(!TEST_DATABASE_URL)('session routes with a real database', () => {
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

  function logIn(email: string, password = TEST_PASSWORD) {
    return setup.app.inject({ method: 'POST', url: '/api/sessions', payload: { email, password } });
  }

  function whoAmI(token: string | undefined) {
    return setup.app.inject({ method: 'GET', url: '/api/session', cookies: token ? { session: token } : {} });
  }

  describe('POST /api/sessions', () => {
    it('logs in a confirmed account and sets the session cookie', async () => {
      await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');

      const response = await logIn('Ana@Example.com');

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ email: 'ana@example.com' });
      expect(sessionCookieOf(response)).toBeDefined();
      // One row per logged-in device: the earlier login and this one.
      const sessions = await pool.query('SELECT 1 FROM sessions');
      expect(sessions.rowCount).toBe(2);
    });

    it('answers 401 for a wrong password and records the failed attempt', async () => {
      await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');

      const response = await logIn('ana@example.com', 'the wrong password');

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'invalid-credentials' });
      expect(sessionCookieOf(response)).toBeUndefined();
      const attempts = await pool.query('SELECT 1 FROM login_attempts');
      expect(attempts.rowCount).toBe(1);
    });

    it('answers 401, the same as a wrong password, for an email with no account', async () => {
      const response = await logIn('nobody@example.com');

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'invalid-credentials' });
    });

    it('answers 403 for the right password of an email that is not confirmed', async () => {
      await setup.app.inject({ method: 'POST', url: '/api/accounts', payload: { email: 'ana@example.com', password: TEST_PASSWORD } });

      const response = await logIn('ana@example.com');

      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: 'email-not-confirmed' });
    });

    it('blocks login after 5 failed attempts, even with the right password (US-E2-01)', async () => {
      await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');
      for (let attempt = 0; attempt < 5; attempt++) await logIn('ana@example.com', 'the wrong password');

      const response = await logIn('ana@example.com');

      expect(response.statusCode).toBe(429);
      expect(response.json()).toEqual({ error: 'login-blocked' });
    });
  });

  describe('GET /api/session', () => {
    it('answers the email of the logged-in user', async () => {
      const token = await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');

      const response = await whoAmI(token);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ email: 'ana@example.com' });
    });

    it('answers 401 without a session cookie', async () => {
      const response = await whoAmI(undefined);
      expect(response.statusCode).toBe(401);
    });

    it('answers 401 for an expired session', async () => {
      const token = await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');
      // Instead of waiting 30 days, move the expiry into the past.
      await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute'");

      const response = await whoAmI(token);

      expect(response.statusCode).toBe(401);
    });
  });

  describe('DELETE /api/session', () => {
    it('logs out this device only: its session stops working, the other device stays logged in', async () => {
      const laptop = await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');
      const phone = sessionCookieOf(await logIn('ana@example.com'));

      const response = await setup.app.inject({ method: 'DELETE', url: '/api/session', cookies: { session: laptop } });

      expect(response.statusCode).toBe(204);
      expect((await whoAmI(laptop)).statusCode).toBe(401);
      expect((await whoAmI(phone)).statusCode).toBe(200);
    });

    it('answers 204 when nobody is logged in', async () => {
      const response = await setup.app.inject({ method: 'DELETE', url: '/api/session' });
      expect(response.statusCode).toBe(204);
    });
  });
});
