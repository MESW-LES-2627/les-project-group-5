/**
 * Who is logged in, as read from the session cookie. Every route with a user's own data
 * (settings, game progress...) gets the user from here, never from an id sent by the browser (US-E2-05).
 */
export interface CurrentUser {
  userId: string;
  email: string;
}

/** The cookie that carries the session token. Set by the login route, read before every protected route. */
export const SESSION_COOKIE = 'session';

/**
 * Finds the user of a session token. Implemented by the accounts feature (SessionService);
 * other features only see this interface, so they don't depend on accounts (CLAUDE.md, rule 5).
 */
export interface SessionReader {
  /** The user of the session, or null if the token is missing, malformed, unknown or expired. */
  currentUser(token: string | undefined): Promise<CurrentUser | null>;
}

/**
 * The user of a route protected by requireUser (see app.ts). requireUser already answered 401 when
 * there was no user, so a missing one here is a programming mistake: the route forgot requireUser.
 */
export function userOf(request: { user: CurrentUser | null }): CurrentUser {
  if (!request.user) throw new Error('This route reads the user but does not use requireUser.');
  return request.user;
}
