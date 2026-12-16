import type { PitchClass } from '@instrument/domain';
import type { ExerciseProgressResult } from '../api/ApiClient';
import type { GameExercise } from './exerciseData';

export type NoteAttemptResult = 'incorrect' | 'correct' | 'completed';

/** Tracks the player's position in one sequence; a wrong note resets the whole sequence. */
export class NoteSequenceAttempt {
  private matchedNotes = 0;

  constructor(private readonly sequence: readonly PitchClass[]) {}

  get progress(): number {
    return this.matchedNotes;
  }

  submit(note: PitchClass): NoteAttemptResult {
    if (note !== this.sequence[this.matchedNotes]) {
      this.matchedNotes = 0;
      return 'incorrect';
    }

    this.matchedNotes += 1;
    return this.matchedNotes === this.sequence.length ? 'completed' : 'correct';
  }

  reset(): void {
    this.matchedNotes = 0;
  }
}

/** Most stars an exercise can earn: finishing on the first attempt. */
export const MAX_STARS = 3;

/**
 * Stars for an exercise, from its best result: 1 attempt = 3 stars, 2 = 2, 3 = 1.
 * The completion message and "Level info" both use this, so they always agree.
 */
export function exerciseStars(result: ExerciseProgressResult | undefined): number {
  if (result?.status !== 'completed' || result.bestAttempts === null) return 0;
  return Math.max(0, MAX_STARS + 1 - result.bestAttempts);
}

/** Star rating as symbols, for example "★★☆" for 2 stars. */
export function formatStars(stars: number): string {
  return '★'.repeat(stars) + '☆'.repeat(MAX_STARS - stars);
}

/** "1 attempt" or "N attempts". */
export function formatAttempts(count: number): string {
  return `${count} ${count === 1 ? 'attempt' : 'attempts'}`;
}

/** Orders exercises by level while retaining JSON order for exercises at the same level. */
export function orderExercises(exercises: readonly GameExercise[]): GameExercise[] {
  return exercises
    .map((exercise, index) => ({ exercise, index }))
    .sort((left, right) => left.exercise.level - right.exercise.level || left.index - right.index)
    .map(({ exercise }) => exercise);
}

export function availableLevels(exercises: readonly GameExercise[]): number[] {
  return [...new Set(exercises.map(({ level }) => level))].sort((left, right) => left - right);
}

/** A level opens after every exercise in all earlier levels has been completed. */
export function isLevelUnlocked(
  level: number,
  exercises: readonly GameExercise[],
  results: readonly ExerciseProgressResult[],
): boolean {
  const completedIds = completedExerciseIds(results);
  return exercises
    .filter((exercise) => exercise.level < level)
    .every((exercise) => completedIds.has(String(exercise.id)));
}

/** Returns the first exercise not completed by this player, or null when all are complete. */
export function firstIncompleteExercise(
  exercises: readonly GameExercise[],
  results: readonly ExerciseProgressResult[],
): GameExercise | null {
  return firstIncompleteExerciseInLevel(null, exercises, results);
}

export function firstIncompleteExerciseInLevel(
  level: number | null,
  exercises: readonly GameExercise[],
  results: readonly ExerciseProgressResult[],
): GameExercise | null {
  const completedIds = completedExerciseIds(results);
  return orderExercises(exercises).find((exercise) => isIncompleteAtLevel(exercise, level, completedIds)) ?? null;
}

function completedExerciseIds(results: readonly ExerciseProgressResult[]): Set<string> {
  return new Set(results.filter((result) => result.status === 'completed').map((result) => result.exerciseId));
}

function isIncompleteAtLevel(exercise: GameExercise, level: number | null, completedIds: Set<string>): boolean {
  return (level === null || exercise.level === level) && !completedIds.has(String(exercise.id));
}
