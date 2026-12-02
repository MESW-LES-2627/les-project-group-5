import { describe, expect, it } from 'vitest';
import { LoginAttemptPolicy } from './LoginAttemptPolicy';

const NOW = new Date('2026-12-02T12:00:00.000Z');

describe('LoginAttemptPolicy', () => {
  it('blocks when the configured number of attempts fall within the window', () => {
    const policy = new LoginAttemptPolicy(3, 15 * 60 * 1000);
    const attempts = [
      new Date(NOW.getTime() - 3 * 60 * 1000),
      new Date(NOW.getTime() - 2 * 60 * 1000),
      new Date(NOW.getTime() - 1 * 60 * 1000),
    ];

    expect(policy.isBlocked(attempts, NOW)).toBe(true);
    expect(policy.isBlocked(attempts.slice(1), NOW)).toBe(false);
  });

  it('ignores attempts at the window boundary and in the future', () => {
    const policy = new LoginAttemptPolicy(1, 15 * 60 * 1000);
    const attempts = [
      new Date(NOW.getTime() - 15 * 60 * 1000),
      new Date(NOW.getTime() + 1),
    ];

    expect(policy.isBlocked(attempts, NOW)).toBe(false);
    expect(policy.isBlocked([...attempts, new Date(NOW.getTime() - 15 * 60 * 1000 + 1)], NOW)).toBe(true);
  });

  it('rejects nonpositive limits and windows', () => {
    expect(() => new LoginAttemptPolicy(0, 1000)).toThrow(RangeError);
    expect(() => new LoginAttemptPolicy(-1, 1000)).toThrow(RangeError);
    expect(() => new LoginAttemptPolicy(1, 0)).toThrow(RangeError);
    expect(() => new LoginAttemptPolicy(1, -1)).toThrow(RangeError);
  });
});
