import { afterEach, describe, expect, it, vi } from 'vitest';
import { positiveIntegerEnv, readConfig, readSmtpConfig } from './env';

// Clear every SMTP variable first, so a real packages/server/.env cannot change the results.
function setEnv(values: { EMAIL_USER?: string; EMAIL_PASS?: string }): void {
  for (const name of ['EMAIL_USER', 'EMAIL_PASS', 'EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT']) vi.stubEnv(name, '');
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('readSmtpConfig', () => {
  it('returns undefined when neither EMAIL_USER nor EMAIL_PASS is set (emails only go to the log)', () => {
    setEnv({});
    expect(readSmtpConfig()).toBeUndefined();
  });

  it('fails when only EMAIL_USER is set', () => {
    setEnv({ EMAIL_USER: 'me@gmail.com' });
    expect(() => readSmtpConfig()).toThrow('Missing EMAIL_PASS');
  });

  it('fails when only EMAIL_PASS is set', () => {
    setEnv({ EMAIL_PASS: 'app-password' });
    expect(() => readSmtpConfig()).toThrow('Missing EMAIL_USER');
  });

  it('uses Gmail defaults when both are set', () => {
    setEnv({ EMAIL_USER: 'me@gmail.com', EMAIL_PASS: 'app-password' });
    expect(readSmtpConfig()).toEqual({
      host: 'smtp.gmail.com',
      port: 465,
      user: 'me@gmail.com',
      pass: 'app-password',
      from: 'me@gmail.com',
    });
  });
});

describe('readConfig without email settings', () => {
  it('writes emails to the log on a local address', () => {
    setEnv({});
    vi.stubEnv('APP_BASE_URL', '');
    vi.stubEnv('DATABASE_URL', 'postgresql://localhost/test');
    expect(readConfig('http://localhost:5173').smtp).toBeUndefined();
  });

  it('does not start a deployed app (https), so its log never gets the one-time links', () => {
    setEnv({});
    vi.stubEnv('APP_BASE_URL', '');
    vi.stubEnv('DATABASE_URL', 'postgresql://localhost/test');
    expect(() => readConfig('https://example.vercel.app')).toThrow('Email is not configured');
  });

  it('starts a deployed app when email is configured', () => {
    setEnv({ EMAIL_USER: 'me@gmail.com', EMAIL_PASS: 'app-password' });
    vi.stubEnv('APP_BASE_URL', 'https://example.vercel.app');
    vi.stubEnv('DATABASE_URL', 'postgresql://localhost/test');
    expect(readConfig().smtp?.user).toBe('me@gmail.com');
  });
});

describe('positiveIntegerEnv (login block settings, US-E2-01)', () => {
  it('uses the default when the variable is not set', () => {
    vi.stubEnv('LOGIN_ATTEMPT_LIMIT', '');
    expect(positiveIntegerEnv('LOGIN_ATTEMPT_LIMIT', 5)).toBe(5);
  });

  it('uses the value of the variable when it is set', () => {
    vi.stubEnv('LOGIN_ATTEMPT_LIMIT', '3');
    expect(positiveIntegerEnv('LOGIN_ATTEMPT_LIMIT', 5)).toBe(3);
  });

  it.each(['0', '-2', '1.5', 'abc'])('stops at start-up when the value is %s', (value) => {
    vi.stubEnv('LOGIN_ATTEMPT_LIMIT', value);
    expect(() => positiveIntegerEnv('LOGIN_ATTEMPT_LIMIT', 5)).toThrow('LOGIN_ATTEMPT_LIMIT must be a positive integer.');
  });
});
