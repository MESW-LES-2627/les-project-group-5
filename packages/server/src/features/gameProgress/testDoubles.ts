import type {
  ExerciseProgress,
  ExerciseProgressRepository,
  ExerciseProgressTransition,
} from './ExerciseProgressRepository';
import { ExerciseProgressService } from './ExerciseProgressService';

/** In-memory progress storage for exercising the service rules without a database. */
export class InMemoryExerciseProgressRepository implements ExerciseProgressRepository {
  private readonly results = new Map<string, ExerciseProgress>();

  async listForUser(userId: string): Promise<readonly ExerciseProgress[]> {
    return [...this.results.entries()]
      .filter(([key]) => key.startsWith(`${userId}:`))
      .map(([, result]) => result);
  }

  async updateForExercise(
    userId: string,
    exerciseId: string,
    transition: ExerciseProgressTransition,
  ): Promise<ExerciseProgress | null> {
    const key = this.key(userId, exerciseId);
    const updated = transition(this.results.get(key) ?? null);
    if (updated) this.results.set(key, updated);
    return updated;
  }

  private key(userId: string, exerciseId: string): string {
    return `${userId}:${exerciseId}`;
  }
}

export function fakeExerciseProgressService(): ExerciseProgressService {
  return new ExerciseProgressService(new InMemoryExerciseProgressRepository());
}
