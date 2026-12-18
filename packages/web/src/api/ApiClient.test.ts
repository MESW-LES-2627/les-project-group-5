import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAYER_SETTINGS, ScaleType, SoundPreset } from '@instrument/domain';
import { ApiClient } from './ApiClient';

/** A fake fetch that always gives the same answer, so no server is needed. */
function answering(status: number, body: unknown): typeof fetch {
  return async () => new Response(JSON.stringify(body), { status });
}

describe('ApiClient.checkHealth', () => {
  it('reports server and database online when both answer', async () => {
    const api = new ApiClient(answering(200, { status: 'ok', database: 'online' }));
    expect(await api.checkHealth()).toEqual({ server: true, database: true });
  });

  it('reports the server online but the database offline', async () => {
    const api = new ApiClient(answering(200, { status: 'ok', database: 'offline' }));
    expect(await api.checkHealth()).toEqual({ server: true, database: false });
  });

  it('reports both offline when the server answers with an error', async () => {
    const api = new ApiClient(answering(502, { status: 'ok', database: 'online' }));
    expect(await api.checkHealth()).toEqual({ server: false, database: false });
  });

  it('reports both offline when the answer is not the expected one', async () => {
    const api = new ApiClient(answering(200, { hello: 'world' }));
    expect(await api.checkHealth()).toEqual({ server: false, database: false });
  });

  it('reports both offline when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).checkHealth()).toEqual({ server: false, database: false });
  });
});

describe('ApiClient.signUp', () => {
  it('sends the email and password as JSON to POST /api/accounts', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ status: 'check-your-email' }), { status: 202 });
    };
    await new ApiClient(recording).signUp('ana@mail.com', 'a long enough password');
    expect(request?.url).toBe('/api/accounts');
    expect(request?.init?.method).toBe('POST');
    expect(JSON.parse(String(request?.init?.body))).toEqual({ email: 'ana@mail.com', password: 'a long enough password' });
  });

  it('reports "sent" when the server accepts the sign-up', async () => {
    const api = new ApiClient(answering(202, { status: 'check-your-email' }));
    expect(await api.signUp('ana@mail.com', 'a long enough password')).toEqual({ kind: 'sent' });
  });

  it('reports the rejected fields', async () => {
    const api = new ApiClient(answering(400, { errors: { email: 'invalid-format', password: 'too-short' } }));
    expect(await api.signUp('nope', 'short')).toEqual({
      kind: 'rejected',
      errors: { email: 'invalid-format', password: 'too-short' },
    });
  });

  it('reports "failed" for a 400 without field errors', async () => {
    const api = new ApiClient(answering(400, { message: 'body must have required property' }));
    expect(await api.signUp('ana@mail.com', 'a long enough password')).toEqual({ kind: 'failed' });
  });

  it('reports "failed" when the server has a problem', async () => {
    const api = new ApiClient(answering(500, {}));
    expect(await api.signUp('ana@mail.com', 'a long enough password')).toEqual({ kind: 'failed' });
  });

  it('reports "failed" when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).signUp('ana@mail.com', 'a long enough password')).toEqual({ kind: 'failed' });
  });
});

describe('ApiClient.confirmEmail', () => {
  it('sends the token as JSON to POST /api/email-confirmations', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ status: 'confirmed' }), { status: 200 });
    };
    await new ApiClient(recording).confirmEmail('the-token');
    expect(request?.url).toBe('/api/email-confirmations');
    expect(request?.init?.method).toBe('POST');
    expect(JSON.parse(String(request?.init?.body))).toEqual({ token: 'the-token' });
  });

  it.each([
    [200, 'confirmed'],
    [410, 'expired'],
    [400, 'invalid'],
    [500, 'failed'],
  ] as const)('maps status %i to "%s"', async (status, answer) => {
    const api = new ApiClient(answering(status, {}));
    expect(await api.confirmEmail('the-token')).toBe(answer);
  });

  it('reports "failed" when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).confirmEmail('the-token')).toBe('failed');
  });
});

describe('ApiClient.resendConfirmation', () => {
  it('sends the email as JSON to POST /api/confirmation-emails', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ status: 'check-your-email' }), { status: 202 });
    };
    expect(await new ApiClient(recording).resendConfirmation('ana@mail.com')).toBe('sent');
    expect(request?.url).toBe('/api/confirmation-emails');
    expect(request?.init?.method).toBe('POST');
    expect(JSON.parse(String(request?.init?.body))).toEqual({ email: 'ana@mail.com' });
  });

  it.each([
    [202, 'sent'],
    [400, 'invalid-email'],
    [500, 'failed'],
  ] as const)('maps status %i to "%s"', async (status, answer) => {
    expect(await new ApiClient(answering(status, {})).resendConfirmation('ana@mail.com')).toBe(answer);
  });

  it('reports "failed" when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).resendConfirmation('ana@mail.com')).toBe('failed');
  });
});

describe('ApiClient.requestPasswordReset', () => {
  it('sends the email as JSON to POST /api/password-reset-emails', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ status: 'check-your-email' }), { status: 202 });
    };
    expect(await new ApiClient(recording).requestPasswordReset('ana@mail.com')).toBe('sent');
    expect(request?.url).toBe('/api/password-reset-emails');
    expect(request?.init?.method).toBe('POST');
    expect(JSON.parse(String(request?.init?.body))).toEqual({ email: 'ana@mail.com' });
  });

  it.each([
    [202, 'sent'],
    [500, 'failed'],
  ] as const)('maps status %i to "%s"', async (status, answer) => {
    expect(await new ApiClient(answering(status, {})).requestPasswordReset('ana@mail.com')).toBe(answer);
  });

  it('reports "failed" when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).requestPasswordReset('ana@mail.com')).toBe('failed');
  });
});

describe('ApiClient.resetPassword', () => {
  it('sends the token and new password to POST /api/password-resets', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ status: 'changed' }), { status: 200 });
    };
    expect(await new ApiClient(recording).resetPassword('the-token', 'a completely new password')).toEqual({
      kind: 'changed',
    });
    expect(request?.url).toBe('/api/password-resets');
    expect(request?.init?.method).toBe('POST');
    expect(JSON.parse(String(request?.init?.body))).toEqual({
      token: 'the-token',
      password: 'a completely new password',
    });
  });

  it('maps invalid links and password errors', async () => {
    const invalidLink = new ApiClient(answering(400, { status: 'invalid-link' }));
    const invalidPassword = new ApiClient(answering(400, { errors: { password: 'too-short' } }));
    expect(await invalidLink.resetPassword('the-token', 'a completely new password')).toEqual({
      kind: 'invalid-link',
    });
    expect(await invalidPassword.resetPassword('the-token', 'short')).toEqual({
      kind: 'rejected',
      errors: { password: 'too-short' },
    });
  });

  it('reports server and network errors', async () => {
    expect(await new ApiClient(answering(500, {})).resetPassword('the-token', 'a completely new password')).toEqual({
      kind: 'failed',
    });
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).resetPassword('the-token', 'a completely new password')).toEqual({
      kind: 'failed',
    });
  });
});

describe('ApiClient.logIn', () => {
  it('sends the email and password as JSON to POST /api/sessions', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ email: 'ana@mail.com' }), { status: 200 });
    };
    expect(await new ApiClient(recording).logIn('ana@mail.com', 'a long enough password')).toEqual({
      kind: 'logged-in',
      email: 'ana@mail.com',
    });
    expect(request?.url).toBe('/api/sessions');
    expect(request?.init?.method).toBe('POST');
  });

  it.each([
    [401, { kind: 'invalid' }],
    [403, { kind: 'not-confirmed' }],
    [429, { kind: 'blocked' }],
    [500, { kind: 'failed' }],
  ] as const)('maps status %i', async (status, answer) => {
    expect(await new ApiClient(answering(status, {})).logIn('ana@mail.com', 'x')).toEqual(answer);
  });

  it('reports "failed" when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).logIn('ana@mail.com', 'x')).toEqual({ kind: 'failed' });
  });
});

describe('ApiClient.currentUser and logOut', () => {
  it('gives the email of the logged-in user', async () => {
    expect(await new ApiClient(answering(200, { email: 'ana@mail.com' })).currentUser()).toBe('ana@mail.com');
  });

  it('gives null for a guest (401)', async () => {
    expect(await new ApiClient(answering(401, { error: 'not-logged-in' })).currentUser()).toBeNull();
  });

  it('gives null when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).currentUser()).toBeNull();
  });

  it('logs out with DELETE /api/session', async () => {
    let method: string | undefined;
    const recording: typeof fetch = async (_input, init) => {
      method = init?.method;
      return new Response(null, { status: 204 });
    };
    expect(await new ApiClient(recording).logOut()).toBe(true);
    expect(method).toBe('DELETE');
  });
});

describe('ApiClient exercise progress', () => {
  const savedResult = {
    exerciseId: '4',
    status: 'in-progress',
    attempts: 2,
    attemptsInRound: 2,
    bestAttempts: null,
  } as const;

  it('loads the signed-in player exercise results', async () => {
    const api = new ApiClient(answering(200, { results: [savedResult] }));
    expect(await api.loadExerciseProgress()).toEqual({ kind: 'loaded', results: [savedResult] });
  });

  it('records an attempt using the exercise id and outcome', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const recording: typeof fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify(savedResult), { status: 200 });
    };

    expect(await new ApiClient(recording).recordExerciseAttempt('4', 'failed'))
      .toEqual({ kind: 'saved', result: savedResult });
    expect(request?.url).toBe('/api/game-progress/4/attempts');
    expect(request?.init?.method).toBe('POST');
    expect(JSON.parse(String(request?.init?.body))).toEqual({ outcome: 'failed' });
  });

  it('restarts a failed exercise and reports server conflicts', async () => {
    let url = '';
    const recording: typeof fetch = async (input) => {
      url = String(input);
      return new Response(JSON.stringify({ ...savedResult, attemptsInRound: 0 }), { status: 200 });
    };
    expect(await new ApiClient(recording).restartExercise('4')).toMatchObject({ kind: 'saved' });
    expect(url).toBe('/api/game-progress/4/restart');
    expect(await new ApiClient(answering(409, {})).restartExercise('4')).toEqual({ kind: 'conflict' });
  });

  it('reports malformed or unavailable progress responses as failed', async () => {
    expect(await new ApiClient(answering(200, { results: ['bad'] })).loadExerciseProgress()).toEqual({ kind: 'failed' });
    expect(await new ApiClient(answering(200, {
      results: [{ ...savedResult, bestAttempts: 4 }],
    })).loadExerciseProgress()).toEqual({ kind: 'failed' });
    expect(await new ApiClient(answering(500, {})).loadExerciseProgress()).toEqual({ kind: 'failed' });
  });
});

describe('ApiClient.loadSettings', () => {
  const saved = {
    version: 1,
    playWith: 'head',
    hand: 'Left',
    cameraPreview: false,
    pitch: 'F#',
    scale: 'natural-minor',
    layout: 'piano',
    sensitivity: 0.3,
  };

  it('returns the settings saved in the account', async () => {
    const api = new ApiClient(answering(200, saved));
    expect(await api.loadSettings()).toEqual({
      kind: 'found',
      settings: {
        playWith: 'head',
        hand: 'Left',
        cameraPreview: false,
        pitch: 'F#',
        scale: ScaleType.NATURAL_MINOR,
        layout: 'piano',
        sensitivity: 0.3,
        sound: SoundPreset.SOFT,
      },
    });
  });

  it('gives the default for a saved setting it does not know', async () => {
    const api = new ApiClient(answering(200, { ...saved, layout: 'harp' }));
    const answer = await api.loadSettings();
    expect(answer.kind === 'found' && answer.settings.layout).toBe(DEFAULT_PLAYER_SETTINGS.layout);
  });

  it('returns "none" when the account has no saved settings', async () => {
    const api = new ApiClient(async () => new Response(null, { status: 204 }));
    expect(await api.loadSettings()).toEqual({ kind: 'none' });
  });

  it('returns "failed" when the server answers with an error', async () => {
    expect(await new ApiClient(answering(500, {})).loadSettings()).toEqual({ kind: 'failed' });
  });

  it('returns "failed" when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).loadSettings()).toEqual({ kind: 'failed' });
  });
});

describe('ApiClient.saveSettings', () => {
  it('sends the settings in their saved form to PUT /api/settings', async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const api = new ApiClient(async (url, init) => {
      request = { url: String(url), init };
      return new Response(null, { status: 204 });
    });

    expect(await api.saveSettings({ ...DEFAULT_PLAYER_SETTINGS, pitch: 'D' })).toBe(true);
    expect(request?.url).toBe('/api/settings');
    expect(request?.init?.method).toBe('PUT');
    expect(JSON.parse(String(request?.init?.body))).toEqual({
      version: 1,
      playWith: 'hand',
      hand: 'Right',
      cameraPreview: true,
      pitch: 'D',
      scale: 'major',
      layout: 'pad-grid',
      sensitivity: 0.5,
      sound: 'soft',
    });
  });

  it('returns false when the server rejects the settings', async () => {
    expect(await new ApiClient(answering(400, { error: 'invalid-settings' })).saveSettings(DEFAULT_PLAYER_SETTINGS))
      .toBe(false);
  });

  it('returns false when the server can not be reached', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await new ApiClient(failing).saveSettings(DEFAULT_PLAYER_SETTINGS)).toBe(false);
  });
});
