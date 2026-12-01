export type ExerciseProgressStatus = 'in-progress' | 'completed' | 'failed';
export type AttemptOutcome = 'completed' | 'failed';

export interface ExerciseProgress {
  readonly exerciseId: string;
  readonly status: ExerciseProgressStatus;
  /** Total finished attempts across restarts. */
  readonly attempts: number;
  /** Failed or completed attempts in the current set of three. */
  readonly attemptsInRound: number;
  /** Fewest attempts used by any successful run, or null until one is recorded. */
  readonly bestAttempts: number | null;
}

/** Storage contract for a player's exercise results. */
export interface ExerciseProgressRepository {
  listForUser(userId: string): Promise<readonly ExerciseProgress[]>;
  recordAttempt(userId: string, exerciseId: string, outcome: AttemptOutcome): Promise<ExerciseProgress | null>;
  restart(userId: string, exerciseId: string): Promise<ExerciseProgress | null>;
}
