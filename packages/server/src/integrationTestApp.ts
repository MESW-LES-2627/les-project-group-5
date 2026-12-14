import { LoginAttemptPolicy } from '@instrument/domain';
import { buildApp } from './app';
import { AccountEmails } from './features/accounts/AccountEmails';
import { AccountService } from './features/accounts/AccountService';
import { PostgresAccountRepository } from './features/accounts/PostgresAccountRepository';
import { PostgresSessionRepository } from './features/accounts/PostgresSessionRepository';
import { ScryptPasswordHasher } from './features/accounts/ScryptPasswordHasher';
import { SessionService } from './features/accounts/SessionService';
import { RecordingEmailSender } from './features/accounts/testDoubles';
import { ExerciseProgressService } from './features/gameProgress/ExerciseProgressService';
import { PostgresExerciseProgressRepository } from './features/gameProgress/PostgresExerciseProgressRepository';
import { PostgresDatabaseStatus } from './features/health/PostgresDatabaseStatus';
import { PostgresSettingsRepository } from './features/settings/PostgresSettingsRepository';
import { SettingsService } from './features/settings/SettingsService';
import type { createTestPool } from './shared/database/testDatabase';

/**
 * For the integration tests (*.integration.test.ts) only: the app is never built this way.
 * See "Integration tests" in docs/developer-guide.md.
 */

/** The app buildApp returns (named this way because only controllers and app.ts may import Fastify). */
type App = ReturnType<typeof buildApp>;

/** A password that passes the password rules (US-E1-01). */
export const TEST_PASSWORD = 'a long enough password';

/** The test database pool (named this way because only database files may import pg). */
type Pool = ReturnType<typeof createTestPool>;

/**
 * The real app on the test database: the same repositories and services as createDependencies.ts
 * (keep the two the same when the wiring changes). Only the emails are not real: they are kept in
 * `emails.sent`, so a test can open the link inside them.
 */
export function buildIntegrationApp(pool: Pool): { app: App; emails: RecordingEmailSender } {
  const emails = new RecordingEmailSender();
  const passwords = new ScryptPasswordHasher();
  // The production defaults (see .env.example): 5 failed attempts block login for 15 minutes.
  const loginAttemptPolicy = new LoginAttemptPolicy(5, 15 * 60 * 1000);
  const app = buildApp({
    logger: false,
    database: new PostgresDatabaseStatus(pool),
    accounts: new AccountService(
      new PostgresAccountRepository(pool),
      passwords,
      emails,
      new AccountEmails('http://localhost:5173'),
    ),
    sessions: new SessionService(new PostgresSessionRepository(pool), passwords, loginAttemptPolicy),
    exerciseProgress: new ExerciseProgressService(new PostgresExerciseProgressRepository(pool)),
    settings: new SettingsService(new PostgresSettingsRepository(pool)),
    secureCookies: false,
  });
  return { app, emails };
}

/** The token in the link of the last email sent, as the person would open it. */
export function tokenFromLastEmail(emails: RecordingEmailSender): string {
  const text = emails.sent.at(-1)?.text ?? '';
  const match = /token=([A-Za-z0-9_-]{43})/.exec(text);
  if (!match) throw new Error(`No link with a token in the last email:\n${text}`);
  return match[1];
}

/** The session token the login route put in its cookie, or undefined if it set none. */
export function sessionCookieOf(response: { cookies: { name: string; value: string }[] }): string | undefined {
  return response.cookies.find((cookie) => cookie.name === 'session')?.value;
}

/**
 * Signs up, confirms the email through the link in the email, and logs in, all through the real routes.
 * Returns the session token, to send as the "session" cookie.
 */
export async function signUpAndLogIn(app: App, emails: RecordingEmailSender, email: string): Promise<string> {
  await app.inject({ method: 'POST', url: '/api/accounts', payload: { email, password: TEST_PASSWORD } });
  await app.inject({ method: 'POST', url: '/api/email-confirmations', payload: { token: tokenFromLastEmail(emails) } });
  const login = await app.inject({ method: 'POST', url: '/api/sessions', payload: { email, password: TEST_PASSWORD } });
  const token = sessionCookieOf(login);
  if (!token) throw new Error(`Login failed with ${login.statusCode}: ${login.body}`);
  return token;
}
