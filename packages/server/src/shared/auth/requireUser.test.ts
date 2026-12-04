import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';
import { createRequireUser } from '../../app';
import { SessionService } from '../../features/accounts/SessionService';
import { FakePasswordHasher, InMemoryAccountRepository, InMemorySessionRepository, TEST_LOGIN_ATTEMPT_POLICY } from '../../features/accounts/testDoubles';
import { userOf } from './CurrentUser';

const NOW = new Date('2026-11-25T10:00:00Z');
const PASSWORD = 'a long enough password';
const IP = '192.0.2.1';
const clock = { now: NOW };

// Two confirmed accounts, and a server with one protected route that answers with the user it sees.
const accounts = new InMemoryAccountRepository();
const passwords = new FakePasswordHasher();
for (const email of ['ana@mail.com', 'bia@mail.com']) {
  await accounts.createUnconfirmed({
    email,
    passwordHash: await passwords.hash(PASSWORD),
    confirmationTokenHash: `token-of-${email}`,
    confirmationExpiresAt: NOW,
  });
}
for (const account of accounts.accounts) account.emailConfirmedAt = NOW;
const sessions = new SessionService(
  new InMemorySessionRepository(accounts),
  passwords,
  TEST_LOGIN_ATTEMPT_POLICY,
  () => clock.now,
);

const app = Fastify();
app.register(cookie);
app.decorateRequest('user', null);
const requireUser = createRequireUser(sessions);
app.get('/api/my-data', { preHandler: requireUser }, async (request) => ({ userId: userOf(request).userId }));
afterAll(() => app.close());

async function tokenOf(email: string): Promise<string> {
  const result = await sessions.logIn(email, PASSWORD, IP);
  if (result.outcome !== 'logged-in') throw new Error('login failed');
  return result.token;
}

function myData(token?: string) {
  return app.inject({ method: 'GET', url: '/api/my-data', cookies: token ? { session: token } : {} });
}

describe('requireUser (US-E2-05)', () => {
  it('lets a valid session through, with its own user', async () => {
    const response = await myData(await tokenOf('ana@mail.com'));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ userId: accounts.accounts[0].id });
  });

  it('gives each user only their own id', async () => {
    const ana = await myData(await tokenOf('ana@mail.com'));
    const bia = await myData(await tokenOf('bia@mail.com'));
    expect(ana.json().userId).not.toBe(bia.json().userId);
    expect(bia.json()).toEqual({ userId: accounts.accounts[1].id });
  });

  it.each([
    ['no cookie', undefined],
    ['a malformed token', 'nope'],
    ['an unknown token', 'A'.repeat(43)],
  ])('answers 401 with %s, and the route never runs', async (_case, token) => {
    const response = await myData(token);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'not-logged-in' });
  });

  it('answers 401 after logging out, even with an old copy of the cookie', async () => {
    const token = await tokenOf('ana@mail.com');
    await sessions.logOut(token);
    expect((await myData(token)).statusCode).toBe(401);
  });

  it('answers 401 when the session has expired', async () => {
    const token = await tokenOf('ana@mail.com');
    clock.now = new Date('2026-12-25T10:00:00Z');
    try {
      expect((await myData(token)).statusCode).toBe(401);
    } finally {
      clock.now = NOW;
    }
  });
});

describe('userOf', () => {
  it('fails loudly when a route reads the user without requireUser', () => {
    expect(() => userOf({ user: null })).toThrow('does not use requireUser');
  });
});
