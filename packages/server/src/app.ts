import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type preHandlerAsyncHookHandler } from 'fastify';
import { AccountController } from './features/accounts/AccountController';
import type { AccountService } from './features/accounts/AccountService';
import { SessionController } from './features/accounts/SessionController';
import type { SessionService } from './features/accounts/SessionService';
import { ExerciseProgressController } from './features/gameProgress/ExerciseProgressController';
import type { ExerciseProgressService } from './features/gameProgress/ExerciseProgressService';
import { HealthController } from './features/health/HealthController';
import type { DatabaseStatus } from './features/health/DatabaseStatus';
import { SettingsController } from './features/settings/SettingsController';
import type { SettingsService } from './features/settings/SettingsService';
import { SESSION_COOKIE, type CurrentUser, type SessionReader } from './shared/auth/CurrentUser';

declare module 'fastify' {
  interface FastifyRequest {
    /** The logged-in user, set by requireUser. Null on routes that don't use it. Read it with userOf(). */
    user: CurrentUser | null;
  }
}

export interface AppDependencies {
  logger: boolean;
  database: DatabaseStatus;
  accounts: AccountService;
  sessions: SessionService;
  exerciseProgress: ExerciseProgressService;
  settings: SettingsService;
  /** True when the app runs on https: the session cookie is then only sent encrypted. */
  secureCookies: boolean;
  /**
   * True only behind a proxy that writes the X-Forwarded-For header itself (Vercel does).
   * Then request.ip is the player's address, not the proxy's, so the login block (US-E2-01) is per player.
   * Never true when the server can be reached directly: anyone could then send a fake X-Forwarded-For.
   */
  trustProxy?: boolean;
}

/**
 * Runs before every route with a user's own data (US-E2-05): `app.get(url, { preHandler: requireUser }, ...)`.
 * Without a valid session it answers 401 and the route never runs. Otherwise it puts the user in request.user,
 * so the route takes the user from the session, never from an id sent by the browser.
 * Only routes that need it read the session, so routes like the health check don't ask the database.
 */
export function createRequireUser(sessions: SessionReader): preHandlerAsyncHookHandler {
  return async (request, reply) => {
    const user = await sessions.currentUser(request.cookies[SESSION_COOKIE]);
    if (!user) return reply.code(401).send({ error: 'not-logged-in' });
    request.user = user;
  };
}

/** Builds the server with every feature's routes, without starting it. Tests use it directly, with no network. */
export function buildApp(dependencies: AppDependencies): FastifyInstance {
  const app = Fastify({ logger: dependencies.logger, trustProxy: dependencies.trustProxy ?? false });
  // Reads the Cookie header of each request into request.cookies, and lets routes set cookies.
  app.register(cookie);
  app.decorateRequest('user', null);
  const requireUser = createRequireUser(dependencies.sessions);
  new HealthController(dependencies.database).register(app);
  new AccountController(dependencies.accounts).register(app);
  new SessionController(dependencies.sessions, dependencies.secureCookies, requireUser).register(app);
  new ExerciseProgressController(dependencies.exerciseProgress, requireUser).register(app);
  new SettingsController(dependencies.settings, requireUser).register(app);
  return app;
}
