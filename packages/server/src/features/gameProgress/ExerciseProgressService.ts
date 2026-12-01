import type {
  AttemptOutcome,
  ExerciseProgress,
  ExerciseProgressRepository,
} from './ExerciseProgressRepository';

// The server cannot import the web package, so keep this list aligned with public/exercises.json.
const exerciseIds = new Set(['1', '2', '3', '4']);

/** Applies the rules for recording and restarting exercise attempts. */
export class ExerciseProgressService {
  constructor(private readonly repository: ExerciseProgressRepository) {}

  isKnownExercise(exerciseId: string): boolean {
    return exerciseIds.has(exerciseId);
  }

  listForUser(userId: string): Promise<readonly ExerciseProgress[]> {
    return this.repository.listForUser(userId);
  }

  async recordAttempt(
    userId: string,
    exerciseId: string,
    outcome: AttemptOutcome,
  ): Promise<ExerciseProgress | null> {
    if (!this.isKnownExercise(exerciseId)) return null;
    return this.repository.updateForExercise(userId, exerciseId, (existing) => {
      if (isFinalResult(existing)) return null;

      const attemptsInRound = (existing?.attemptsInRound ?? 0) + 1;
      return {
        exerciseId,
        status: statusAfterAttempt(existing, outcome, attemptsInRound),
        attempts: (existing?.attempts ?? 0) + 1,
        attemptsInRound,
        bestAttempts: bestAttemptsAfter(existing, outcome, attemptsInRound),
      };
    });
  }

  async restart(userId: string, exerciseId: string): Promise<ExerciseProgress | null> {
    if (!this.isKnownExercise(exerciseId)) return null;
    return this.repository.updateForExercise(userId, exerciseId, (existing) => {
      if (existing?.status !== 'failed' && existing?.status !== 'completed') return null;
      return {
        ...existing,
        status: existing.status === 'failed' ? 'in-progress' : existing.status,
        attemptsInRound: 0,
      };
    });
  }
}

function isFinalResult(result: ExerciseProgress | null): boolean {
  return result?.status === 'failed'
    || (result?.status === 'completed' && result.attemptsInRound >= 3);
}

function statusAfterAttempt(
  existing: ExerciseProgress | null,
  outcome: AttemptOutcome,
  attemptsInRound: number,
): ExerciseProgress['status'] {
  if (existing?.status === 'completed') return 'completed';
  if (outcome === 'completed') return 'completed';
  return attemptsInRound === 3 ? 'failed' : 'in-progress';
}

function bestAttemptsAfter(
  existing: ExerciseProgress | null,
  outcome: AttemptOutcome,
  attemptsInRound: number,
): number | null {
  if (outcome !== 'completed') return existing?.bestAttempts ?? null;
  return existing?.bestAttempts === null || existing?.bestAttempts === undefined
    ? attemptsInRound
    : Math.min(existing.bestAttempts, attemptsInRound);
}
