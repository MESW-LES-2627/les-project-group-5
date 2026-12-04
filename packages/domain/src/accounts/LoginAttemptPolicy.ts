/** Decides whether failed attempts have triggered a login cooldown for a pair. */
export class LoginAttemptPolicy {
  constructor(
    private readonly maxAttempts: number,
    private readonly lockoutDurationMs: number,
  ) {
    if (maxAttempts < 1) {
      throw new RangeError('maxAttempts must be a positive integer');
    }
    if (lockoutDurationMs <= 0) {
      throw new RangeError('lockoutDurationMs must be a positive finite number');
    }
  }

  get attemptLimit(): number {
    return this.maxAttempts;
  }

  isBlocked(attempts: readonly Date[], now: Date): boolean {
    let validAttempts = 0;
    let latestAttemptAt = Number.NEGATIVE_INFINITY;
    for (const attempt of attempts) {
      const attemptedAt = attempt.getTime();
      if (attemptedAt > now.getTime()) continue;
      validAttempts += 1;
      latestAttemptAt = Math.max(latestAttemptAt, attemptedAt);
    }

    return (
      validAttempts >= this.maxAttempts
      && now.getTime() < latestAttemptAt + this.lockoutDurationMs
    );
  }
}
