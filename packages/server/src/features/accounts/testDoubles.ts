import { LoginAttemptPolicy } from '@instrument/domain';
import type { Email, EmailSender } from '../../shared/email/EmailSender';
import type {
  AccountRepository,
  ConfirmationTokenReplacement,
  NewAccount,
  PasswordResetCompletion,
  PasswordResetTokenReplacement,
  StoredConfirmationToken,
} from './AccountRepository';
import { AccountEmails } from './AccountEmails';
import { AccountService } from './AccountService';
import type { PasswordHasher } from './PasswordHasher';
import type { AccountForLogin, SessionRepository, SessionUser } from './SessionRepository';
import { SessionService } from './SessionService';

// Fakes used by the account tests, so they need no database, no slow hashing and send no email.
export const TEST_LOGIN_ATTEMPT_POLICY = new LoginAttemptPolicy(5, 15 * 60 * 1000);

/** An account kept by the in-memory repository. */
export interface StoredAccount extends NewAccount {
  id: string;
  emailConfirmedAt: Date | null;
}

function removeEntriesForUser<T extends { userId: string }>(entries: Map<string, T>, userId: string): void {
  for (const [key, entry] of entries) {
    if (entry.userId === userId) entries.delete(key);
  }
}

function removeLoginAttemptsForEmail(
  attempts: { email: string; ipAddress: string; attemptedAt: Date }[],
  email: string,
): void {
  const remaining = attempts.filter((attempt) => attempt.email !== email);
  attempts.splice(0, attempts.length, ...remaining);
}

/** Keeps accounts in memory, with the same rules as the database: one account per email, one token per account. */
export class InMemoryAccountRepository implements AccountRepository {
  readonly accounts: StoredAccount[] = [];
  /** Confirmation tokens still usable, by hash. */
  readonly confirmationTokens = new Map<string, StoredConfirmationToken>();
  /** Password reset tokens, keyed by their hash. */
  readonly passwordResetTokens = new Map<string, { userId: string; expiresAt: Date; createdAt: Date }>();
  /** Sessions belonging to accounts, shared with the in-memory session repository. */
  readonly sessions = new Map<string, { userId: string; expiresAt: Date }>();
  /** Failed login attempts, keyed by their email so reset completion can clear the account's block. */
  readonly loginAttempts: { email: string; ipAddress: string; attemptedAt: Date }[] = [];

  async createUnconfirmed(account: NewAccount): Promise<boolean> {
    if (this.accounts.some((existing) => existing.email === account.email)) return false;
    const id = `user-${this.accounts.length + 1}`;
    this.accounts.push({ ...account, id, emailConfirmedAt: null });
    this.confirmationTokens.set(account.confirmationTokenHash, { userId: id, expiresAt: account.confirmationExpiresAt });
    return true;
  }

  async findConfirmationToken(tokenHash: string): Promise<StoredConfirmationToken | null> {
    return this.confirmationTokens.get(tokenHash) ?? null;
  }

  async confirmEmail(tokenHash: string, confirmedAt: Date): Promise<boolean> {
    const token = this.confirmationTokens.get(tokenHash);
    if (!token) return false;
    this.confirmationTokens.delete(tokenHash);
    const account = this.accounts.find((existing) => existing.id === token.userId);
    if (account && !account.emailConfirmedAt) account.emailConfirmedAt = confirmedAt;
    return true;
  }

  async replaceConfirmationToken(replacement: ConfirmationTokenReplacement): Promise<boolean> {
    const account = this.accounts.find((existing) => existing.email === replacement.email);
    if (!account || account.emailConfirmedAt) return false;
    const current = [...this.confirmationTokens].find(([, token]) => token.userId === account.id);
    if (current && current[1].expiresAt.getTime() > replacement.replaceIfExpiresBy.getTime()) return false;
    if (current) this.confirmationTokens.delete(current[0]);
    this.confirmationTokens.set(replacement.tokenHash, { userId: account.id, expiresAt: replacement.expiresAt });
    account.confirmationTokenHash = replacement.tokenHash;
    account.confirmationExpiresAt = replacement.expiresAt;
    return true;
  }

  async replacePasswordResetToken(replacement: PasswordResetTokenReplacement): Promise<boolean> {
    const account = this.accounts.find((existing) => existing.email === replacement.email);
    if (!account) return false;
    const current = [...this.passwordResetTokens].find(([, token]) => token.userId === account.id);
    if (current && current[1].createdAt.getTime() > replacement.replaceIfCreatedAtOrBefore.getTime()) return false;
    if (current) this.passwordResetTokens.delete(current[0]);
    this.passwordResetTokens.set(replacement.tokenHash, {
      userId: account.id,
      expiresAt: replacement.expiresAt,
      createdAt: replacement.createdAt,
    });
    return true;
  }

  async completePasswordReset(completion: PasswordResetCompletion): Promise<boolean> {
    const token = this.passwordResetTokens.get(completion.tokenHash);
    if (!token || token.expiresAt.getTime() <= completion.changedAt.getTime()) return false;

    const account = this.accounts.find((existing) => existing.id === token.userId);
    if (!account) return false;

    this.passwordResetTokens.delete(completion.tokenHash);
    account.passwordHash = completion.passwordHash;
    account.emailConfirmedAt ??= completion.changedAt;
    removeEntriesForUser(this.confirmationTokens, account.id);
    removeEntriesForUser(this.sessions, account.id);
    removeLoginAttemptsForEmail(this.loginAttempts, account.email);
    return true;
  }
}

/** A fast, readable stand-in for the real hash. Never use it outside tests. */
export class FakePasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return `hashed:${password}`;
  }

  async verify(password: string, storedHash: string): Promise<boolean> {
    return storedHash === `hashed:${password}`;
  }
}

/** Remembers the emails instead of sending them. */
export class RecordingEmailSender implements EmailSender {
  readonly sent: Email[] = [];

  async send(email: Email): Promise<void> {
    this.sent.push(email);
  }
}

/** Sessions in memory, reading the accounts of an InMemoryAccountRepository. */
export class InMemorySessionRepository implements SessionRepository {
  /** Sessions by token hash. */
  readonly sessions: InMemoryAccountRepository['sessions'];

  constructor(private readonly accounts: InMemoryAccountRepository) {
    this.sessions = accounts.sessions;
  }

  async findAccountForLogin(email: string): Promise<AccountForLogin | null> {
    const account = this.accounts.accounts.find((existing) => existing.email === email);
    return account
      ? { userId: account.id, passwordHash: account.passwordHash, emailConfirmed: account.emailConfirmedAt !== null }
      : null;
  }

  async findRecentLoginAttempts(email: string, ipAddress: string, limit: number): Promise<Date[]> {
    return this.accounts.loginAttempts
      .filter((attempt) => attempt.email === email && attempt.ipAddress === ipAddress)
      .sort((a, b) => b.attemptedAt.getTime() - a.attemptedAt.getTime())
      .slice(0, limit)
      .map((attempt) => attempt.attemptedAt);
  }

  async recordFailedLogin(email: string, ipAddress: string, attemptedAt: Date): Promise<void> {
    this.accounts.loginAttempts.push({ email, ipAddress, attemptedAt });
  }

  async clearLoginAttempts(email: string, ipAddress: string): Promise<void> {
    const remaining = this.accounts.loginAttempts.filter(
      (attempt) => attempt.email !== email || attempt.ipAddress !== ipAddress,
    );
    this.accounts.loginAttempts.splice(0, this.accounts.loginAttempts.length, ...remaining);
  }

  async createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    this.sessions.set(tokenHash, { userId, expiresAt });
  }

  async findSessionUser(tokenHash: string, now: Date): Promise<SessionUser | null> {
    const session = this.sessions.get(tokenHash);
    if (!session || session.expiresAt.getTime() <= now.getTime()) return null;
    const account = this.accounts.accounts.find((existing) => existing.id === session.userId);
    return account ? { userId: account.id, email: account.email } : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteExpiredSessions(now: Date): Promise<void> {
    for (const [tokenHash, session] of this.sessions) {
      if (session.expiresAt.getTime() <= now.getTime()) this.sessions.delete(tokenHash);
    }
  }
}

/** The account part of buildApp's dependencies, built only from fakes, for tests of other routes. */
export function fakeAccountDependencies() {
  const accounts = new InMemoryAccountRepository();
  const passwords = new FakePasswordHasher();
  return {
    accounts: new AccountService(accounts, passwords, new RecordingEmailSender(), new AccountEmails('https://app.example')),
    sessions: new SessionService(new InMemorySessionRepository(accounts), passwords, TEST_LOGIN_ATTEMPT_POLICY),
    secureCookies: false,
  };
}
