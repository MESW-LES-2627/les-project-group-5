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

export type ExerciseProgressTransition = (current: ExerciseProgress | null) => ExerciseProgress | null;

/** Storage contract for a player's exercise results. */
export interface ExerciseProgressRepository {
  listForUser(userId: string): Promise<readonly ExerciseProgress[]>;
  updateForExercise(
    userId: string,
    exerciseId: string,
    transition: ExerciseProgressTransition,
  ): Promise<ExerciseProgress | null>;
}
