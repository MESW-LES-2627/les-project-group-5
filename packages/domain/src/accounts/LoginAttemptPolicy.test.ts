import { describe, expect, it } from 'vitest';
import { LoginAttemptPolicy } from './LoginAttemptPolicy';

const NOW = new Date('2026-12-02T12:00:00.000Z');

describe('LoginAttemptPolicy', () => {
  it('blocks for the full window measured from the threshold attempt', () => {
    const policy = new LoginAttemptPolicy(5, 15 * 60 * 1000);
    const fifthFailureAt = new Date(NOW.getTime() - 60 * 1000);
    const attempts = [
      new Date(NOW.getTime() - 60 * 60 * 1000),
      new Date(NOW.getTime() - 45 * 60 * 1000),
      new Date(NOW.getTime() - 30 * 60 * 1000),
      new Date(NOW.getTime() - 15 * 60 * 1000),
      fifthFailureAt,
    ];

    expect(policy.isBlocked(attempts, NOW)).toBe(true);
    expect(policy.isBlocked(attempts, new Date(fifthFailureAt.getTime() + 15 * 60 * 1000 - 1))).toBe(true);
    expect(policy.isBlocked(attempts, new Date(fifthFailureAt.getTime() + 15 * 60 * 1000))).toBe(false);
    expect(policy.isBlocked(attempts.slice(1), NOW)).toBe(false);
  });

  it('does not count attempts in the future', () => {
    const policy = new LoginAttemptPolicy(5, 15 * 60 * 1000);
    const attempts = [
      new Date(NOW.getTime() - 4 * 60 * 1000),
      new Date(NOW.getTime() - 3 * 60 * 1000),
      new Date(NOW.getTime() - 2 * 60 * 1000),
      new Date(NOW.getTime() - 1 * 60 * 1000),
      new Date(NOW.getTime() + 1),
    ];

    expect(policy.isBlocked(attempts, NOW)).toBe(false);
  });

  it('rejects nonpositive limits and windows', () => {
    expect(() => new LoginAttemptPolicy(0, 1000)).toThrow(RangeError);
    expect(() => new LoginAttemptPolicy(-1, 1000)).toThrow(RangeError);
    expect(() => new LoginAttemptPolicy(1, 0)).toThrow(RangeError);
    expect(() => new LoginAttemptPolicy(1, -1)).toThrow(RangeError);
  });
});
