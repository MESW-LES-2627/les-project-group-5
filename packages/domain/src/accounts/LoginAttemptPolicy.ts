/** Decides whether a login pair has too many failed attempts in the configured time window. */
export class LoginAttemptPolicy {
  constructor(
    private readonly maxAttempts: number,
    private readonly windowMs: number,
  ) {
    if (maxAttempts < 1) {
      throw new RangeError('maxAttempts must be a positive integer');
    }
    if (windowMs <= 0) {
      throw new RangeError('windowMs must be a positive finite number');
    }
  }

  get attemptLimit(): number {
    return this.maxAttempts;
  }

  isBlocked(attempts: readonly Date[], now: Date): boolean {
    const windowStartsAt = now.getTime() - this.windowMs;
    const recentAttempts = attempts.filter((attempt) => {
      const attemptedAt = attempt.getTime();
      return attemptedAt > windowStartsAt && attemptedAt <= now.getTime();
    });

    return recentAttempts.length >= this.maxAttempts;
  }
}
