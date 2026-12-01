import type { AttemptOutcome, ExerciseProgress, ExerciseProgressRepository } from './ExerciseProgressRepository';

/** Applies the rules for recording and restarting exercise attempts. */
export class ExerciseProgressService {
  constructor(private readonly repository: ExerciseProgressRepository) {}

  listForUser(userId: string): Promise<readonly ExerciseProgress[]> {
    return this.repository.listForUser(userId);
  }

  recordAttempt(
    userId: string,
    exerciseId: string,
    outcome: AttemptOutcome,
  ): Promise<ExerciseProgress | null> {
    return this.repository.recordAttempt(userId, exerciseId, outcome);
  }

  restart(userId: string, exerciseId: string): Promise<ExerciseProgress | null> {
    return this.repository.restart(userId, exerciseId);
  }
}
