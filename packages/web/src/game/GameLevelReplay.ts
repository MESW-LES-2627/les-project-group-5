import type { ExerciseProgressResult } from '../api/ApiClient';
import type { GameExercise } from './exerciseData';

/** Replays a fully completed level in its configured exercise order. */
export class GameLevelReplay {
  private level: number | null = null;
  private exercises: readonly GameExercise[] = [];
  private index = -1;

  get isActive(): boolean {
    return this.level !== null;
  }

  /** The level being replayed, or null when no replay is running. */
  get currentLevel(): number | null {
    return this.level;
  }

  start(
    level: number,
    exercises: readonly GameExercise[],
    results: readonly ExerciseProgressResult[],
  ): GameExercise | null {
    const levelExercises = exercises.filter((exercise) => exercise.level === level);
    const completedIds = new Set(
      results.filter((result) => result.status === 'completed').map((result) => result.exerciseId),
    );
    if (!levelExercises.length || !levelExercises.every((exercise) => completedIds.has(String(exercise.id)))) {
      return null;
    }

    this.level = level;
    this.exercises = levelExercises;
    this.index = 0;
    return this.exercises[0] ?? null;
  }

  next(): GameExercise | null {
    if (this.level === null) return null;
    const exercise = this.exercises[this.index + 1];
    if (exercise) {
      this.index += 1;
      return exercise;
    }
    this.cancel();
    return null;
  }

  cancel(): void {
    this.level = null;
    this.exercises = [];
    this.index = -1;
  }
}
