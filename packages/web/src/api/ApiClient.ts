import { fromSaved, toSaved, type PasswordProblem, type PlayerSettings } from '@instrument/domain';

/** What the health check says: whether the server answers, and whether the server can reach its database. */
export interface HealthStatus {
  server: boolean;
  database: boolean;
}

export type ExerciseProgressStatus = 'in-progress' | 'completed' | 'failed';
export type ExerciseAttemptOutcome = 'completed' | 'failed';

export interface ExerciseProgressResult {
  exerciseId: string;
  status: ExerciseProgressStatus;
  attempts: number;
  attemptsInRound: number;
  bestAttempts: number | null;
}

const OFFLINE: HealthStatus = { server: false, database: false };

/** Which sign-up fields the server rejected, and why (same words as the domain rules). */
export interface SignUpErrors {
  email?: 'invalid-format';
  password?: PasswordProblem;
}

/**
 * The answer to a sign-up. "sent" means: check your inbox. On purpose, it doesn't say whether an account was created.
 * "failed" means the server could not be reached or had a problem.
 */
export type SignUpAnswer = { kind: 'sent' } | { kind: 'rejected'; errors: SignUpErrors } | { kind: 'failed' };

/**
 * The answer to a confirmation link (US-E1-02). "invalid" covers a link already used, replaced or malformed.
 * "failed" means the server could not be reached or had a problem.
 */
export type ConfirmEmailAnswer = 'confirmed' | 'expired' | 'invalid' | 'failed';

/**
 * The answer to a login (US-E1-04). "invalid" is the same for a wrong password and an unknown email.
 * "failed" means the server could not be reached or had a problem.
 */
export type LogInAnswer =
  | { kind: 'logged-in'; email: string }
  | { kind: 'invalid' }
  | { kind: 'blocked' }
  | { kind: 'not-confirmed' }
  | { kind: 'failed' };

/**
 * The answer to asking for a new confirmation email (US-E1-03). "sent" is the same whether or not an email
 * was really sent, so it doesn't say whether the account exists. "failed": the server could not be reached.
 */
export type ResendConfirmationAnswer = 'sent' | 'invalid-email' | 'failed';
export type LoadExerciseProgressAnswer =
  | { kind: 'loaded'; results: readonly ExerciseProgressResult[] }
  | { kind: 'failed' };
export type SaveExerciseProgressAnswer =
  | { kind: 'saved'; result: ExerciseProgressResult }
  | { kind: 'conflict' }
  | { kind: 'failed' };

/** The answer to asking for a password reset; "sent" does not reveal whether the account exists. */
export type PasswordResetRequestAnswer = 'sent' | 'failed';

/** The answer to choosing a new password with a reset link. */
export type ResetPasswordAnswer =
  | { kind: 'changed' }
  | { kind: 'invalid-link' }
  | { kind: 'rejected'; errors: { password: PasswordProblem } }
  | { kind: 'failed' };

/**
 * The settings saved in the account (US-E5-07). "none": the account has never saved any (first login).
 * "failed": the server could not be reached or had a problem.
 */
export type LoadSettingsAnswer = { kind: 'found'; settings: PlayerSettings } | { kind: 'none' } | { kind: 'failed' };

const CONFIRM_EMAIL_ANSWERS: Record<number, ConfirmEmailAnswer> = { 200: 'confirmed', 410: 'expired', 400: 'invalid' };

/**
 * The only way the browser talks to the server (enforced by ESLint: `fetch` is not allowed anywhere else).
 * Every server call gets one method here, so pages never deal with URLs or HTTP details.
 */
export class ApiClient {
  constructor(private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init)) {}

  /**
   * Asks the server's health check. Never throws: a network error just means "offline".
   * If the server can't be reached, we can't know about the database either, so both are reported offline.
   */
  async checkHealth(): Promise<HealthStatus> {
    try {
      const response = await this.fetchFn('/api/health');
      if (!response.ok) return OFFLINE;
      const body: unknown = await response.json();
      if (typeof body !== 'object' || body === null) return OFFLINE;
      const { status, database } = body as { status?: unknown; database?: unknown };
      if (status !== 'ok') return OFFLINE;
      return { server: true, database: database === 'online' };
    } catch {
      return OFFLINE;
    }
  }

  /** Creates an account (US-E1-01). Never throws: problems come back as "failed". */
  async signUp(email: string, password: string): Promise<SignUpAnswer> {
    try {
      const response = await this.fetchFn('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (response.status === 202) return { kind: 'sent' };
      if (response.status === 400) {
        const body: unknown = await response.json();
        const errors = (body as { errors?: unknown } | null)?.errors;
        // A 400 without field errors (for example a malformed request) is our bug, not the user's: report it as failed.
        if (typeof errors === 'object' && errors !== null) return { kind: 'rejected', errors: errors as SignUpErrors };
      }
      return { kind: 'failed' };
    } catch {
      return { kind: 'failed' };
    }
  }

  /** Confirms an email with the token from the link (US-E1-02). Never throws: problems come back as "failed". */
  async confirmEmail(token: string): Promise<ConfirmEmailAnswer> {
    try {
      const response = await this.fetchFn('/api/email-confirmations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      return CONFIRM_EMAIL_ANSWERS[response.status] ?? 'failed';
    } catch {
      return 'failed';
    }
  }

  /** Asks for a new confirmation email (US-E1-03). Never throws: problems come back as "failed". */
  async resendConfirmation(email: string): Promise<ResendConfirmationAnswer> {
    try {
      const response = await this.fetchFn('/api/confirmation-emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (response.status === 202) return 'sent';
      if (response.status === 400) return 'invalid-email';
      return 'failed';
    } catch {
      return 'failed';
    }
  }

  /** Asks for a password reset link (US-E1-06). Never reveals whether an account exists. */
  async requestPasswordReset(email: string): Promise<PasswordResetRequestAnswer> {
    try {
      const response = await this.fetchFn('/api/password-reset-emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      return response.status === 202 ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  /** Changes the password using a reset link (US-E1-07). Never throws. */
  async resetPassword(token: string, password: string): Promise<ResetPasswordAnswer> {
    try {
      const response = await this.fetchFn('/api/password-resets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      return await resetPasswordAnswer(response);
    } catch {
      return { kind: 'failed' };
    }
  }

  /** Logs in (US-E1-04). The server sets the session cookie; the page never sees it. Never throws. */
  async logIn(email: string, password: string): Promise<LogInAnswer> {
    try {
      const response = await this.fetchFn('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (response.status === 401) return { kind: 'invalid' };
      if (response.status === 403) return { kind: 'not-confirmed' };
      if (response.status === 429) return { kind: 'blocked' };
      if (response.ok) {
        const email = await emailIn(response);
        if (email) return { kind: 'logged-in', email };
      }
      return { kind: 'failed' };
    } catch {
      return { kind: 'failed' };
    }
  }

  /** The email of the logged-in user, or null for a guest. If the server can't be reached, we treat the player as a guest. */
  async currentUser(): Promise<string | null> {
    try {
      const response = await this.fetchFn('/api/session');
      return response.ok ? await emailIn(response) : null;
    } catch {
      return null;
    }
  }

  /** Logs out on this device (US-E1-05). Returns false if the server could not be reached. */
  async logOut(): Promise<boolean> {
    try {
      const response = await this.fetchFn('/api/session', { method: 'DELETE' });
      return response.ok;
    } catch {
      return false;
    }
  }

  /** Loads the signed-in player's saved exercise results. */
  async loadExerciseProgress(): Promise<LoadExerciseProgressAnswer> {
    try {
      const response = await this.fetchFn('/api/game-progress');
      if (!response.ok) return { kind: 'failed' };
      const body: unknown = await response.json();
      const results = (body as { results?: unknown } | null)?.results;
      if (!Array.isArray(results) || !results.every(isExerciseProgressResult)) return { kind: 'failed' };
      return { kind: 'loaded', results };
    } catch {
      return { kind: 'failed' };
    }
  }

  /** Loads the settings saved in the account (US-E5-07). Never throws: problems come back as "failed". */
  async loadSettings(): Promise<LoadSettingsAnswer> {
    try {
      const response = await this.fetchFn('/api/settings');
      if (response.status === 204) return { kind: 'none' };
      if (!response.ok) return { kind: 'failed' };
      // Forgiving, like the cookie: a setting saved by an older version just gets its default.
      return { kind: 'found', settings: fromSaved(await response.json()) };
    } catch {
      return { kind: 'failed' };
    }
  }

  /** Records a completed or failed sequence attempt for the signed-in player. */
  async recordExerciseAttempt(
    exerciseId: string,
    outcome: ExerciseAttemptOutcome,
  ): Promise<SaveExerciseProgressAnswer> {
    try {
      const response = await this.fetchFn(`/api/game-progress/${encodeURIComponent(exerciseId)}/attempts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome }),
      });
      return await progressSaveAnswer(response);
    } catch {
      return { kind: 'failed' };
    }
  }

  /** Starts a fresh set of attempts after failure or before replaying a completed exercise. */
  async restartExercise(exerciseId: string): Promise<SaveExerciseProgressAnswer> {
    try {
      const response = await this.fetchFn(`/api/game-progress/${encodeURIComponent(exerciseId)}/restart`, {
        method: 'POST',
      });
      return await progressSaveAnswer(response);
    } catch {
      return { kind: 'failed' };
    }
  }

  /** Saves the settings in the account (US-E5-07). Returns false if they could not be saved. Never throws. */
  async saveSettings(settings: PlayerSettings): Promise<boolean> {
    try {
      const response = await this.fetchFn('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toSaved(settings)),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

async function progressSaveAnswer(response: Response): Promise<SaveExerciseProgressAnswer> {
  if (response.status === 409) return { kind: 'conflict' };
  if (!response.ok) return { kind: 'failed' };
  const body: unknown = await response.json();
  return isExerciseProgressResult(body) ? { kind: 'saved', result: body } : { kind: 'failed' };
}

function isExerciseProgressResult(value: unknown): value is ExerciseProgressResult {
  if (typeof value !== 'object' || value === null) return false;
  const result = value as Partial<ExerciseProgressResult>;
  return typeof result.exerciseId === 'string' && isExerciseProgressStatus(result.status)
    && isNonNegativeInteger(result.attempts) && isNonNegativeInteger(result.attemptsInRound)
    && result.attemptsInRound <= 3
    && isBestAttemptCount(result.bestAttempts);
}

function isExerciseProgressStatus(value: unknown): value is ExerciseProgressStatus {
  return value === 'in-progress' || value === 'completed' || value === 'failed';
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isBestAttemptCount(value: unknown): value is number | null {
  return value === null || (isNonNegativeInteger(value) && value >= 1 && value <= 3);
}

/** The "email" field of a JSON answer, or null if it is missing. */
async function emailIn(response: Response): Promise<string | null> {
  const body: unknown = await response.json();
  const email = (body as { email?: unknown } | null)?.email;
  return typeof email === 'string' ? email : null;
}

async function resetPasswordAnswer(response: Response): Promise<ResetPasswordAnswer> {
  if (response.status === 200) return { kind: 'changed' };
  if (response.status !== 400) return { kind: 'failed' };

  const body: unknown = await response.json();
  if (typeof body !== 'object' || body === null) return { kind: 'failed' };
  const { status, errors } = body as { status?: unknown; errors?: unknown };
  if (status === 'invalid-link') return { kind: 'invalid-link' };
  if (typeof errors !== 'object' || errors === null) return { kind: 'failed' };
  const passwordProblem = (errors as { password?: unknown }).password;
  if (passwordProblem === 'too-short' || passwordProblem === 'too-long') {
    return { kind: 'rejected', errors: { password: passwordProblem } };
  }
  return { kind: 'failed' };
}
