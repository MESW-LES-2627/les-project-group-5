import type {
  AttemptOutcome,
  ExerciseProgress,
  ExerciseProgressRepository,
} from './ExerciseProgressRepository';
import { ExerciseProgressService } from './ExerciseProgressService';

/** In-memory progress storage with the same attempt rules as the Postgres repository. */
export class InMemoryExerciseProgressRepository implements ExerciseProgressRepository {
  private readonly results = new Map<string, ExerciseProgress>();

  async listForUser(userId: string): Promise<readonly ExerciseProgress[]> {
    return [...this.results.entries()]
      .filter(([key]) => key.startsWith(`${userId}:`))
      .map(([, result]) => result);
  }

  async recordAttempt(
    userId: string,
    exerciseId: string,
    outcome: AttemptOutcome,
  ): Promise<ExerciseProgress | null> {
    const key = this.key(userId, exerciseId);
    const existing = this.results.get(key);
    if (isFinalResult(existing)) return null;

    const attemptsInRound = (existing?.attemptsInRound ?? 0) + 1;
    const result: ExerciseProgress = {
      exerciseId,
      status: statusAfterAttempt(existing, outcome, attemptsInRound),
      attempts: (existing?.attempts ?? 0) + 1,
      attemptsInRound,
      bestAttempts: bestAttemptsAfter(existing, outcome, attemptsInRound),
    };
    this.results.set(key, result);
    return result;
  }

  async restart(userId: string, exerciseId: string): Promise<ExerciseProgress | null> {
    const key = this.key(userId, exerciseId);
    const existing = this.results.get(key);
    if (existing?.status !== 'failed' && existing?.status !== 'completed') return null;
    const result = {
      ...existing,
      status: existing.status === 'failed' ? 'in-progress' as const : existing.status,
      attemptsInRound: 0,
    };
    this.results.set(key, result);
    return result;
  }

  private key(userId: string, exerciseId: string): string {
    return `${userId}:${exerciseId}`;
  }
}

function isFinalResult(result: ExerciseProgress | undefined): boolean {
  return result?.status === 'failed'
    || (result?.status === 'completed' && result.attemptsInRound >= 3);
}

function statusAfterAttempt(
  existing: ExerciseProgress | undefined,
  outcome: AttemptOutcome,
  attemptsInRound: number,
): ExerciseProgress['status'] {
  if (existing?.status === 'completed') return 'completed';
  if (outcome === 'completed') return 'completed';
  return attemptsInRound === 3 ? 'failed' : 'in-progress';
}

function bestAttemptsAfter(
  existing: ExerciseProgress | undefined,
  outcome: AttemptOutcome,
  attemptsInRound: number,
): number | null {
  if (outcome !== 'completed') return existing?.bestAttempts ?? null;
  return existing?.bestAttempts === null || existing?.bestAttempts === undefined
    ? attemptsInRound
    : Math.min(existing.bestAttempts, attemptsInRound);
}

export function fakeExerciseProgressService(): ExerciseProgressService {
  return new ExerciseProgressService(new InMemoryExerciseProgressRepository());
}
