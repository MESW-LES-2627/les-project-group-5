import { ScaleType } from '@instrument/domain';
import { describe, expect, it } from 'vitest';
import {
  exerciseStars,
  firstIncompleteExercise,
  formatAttempts,
  formatStars,
  isLevelUnlocked,
  NoteSequenceAttempt,
  orderExercises,
} from './GameProgress';
import type { GameExercise } from './exerciseData';
import type { ExerciseProgressResult } from '../api/ApiClient';

function exercise(id: number, level: number, title: string): GameExercise {
  const major = ScaleType.fromId('major');
  if (!major) throw new Error('Missing major scale type in domain.');
  return {
    id,
    level,
    title,
    key: 'C',
    scale: major,
    sequence: ['C', 'D'],
  };
}

describe('NoteSequenceAttempt', () => {
  it('advances for matching notes and completes only after the final note', () => {
    const attempt = new NoteSequenceAttempt(['C', 'D', 'E']);
    expect(attempt.submit('C')).toBe('correct');
    expect(attempt.progress).toBe(1);
    expect(attempt.submit('D')).toBe('correct');
    expect(attempt.submit('E')).toBe('completed');
    expect(attempt.progress).toBe(3);
  });

  it('resets progress immediately when a note is incorrect', () => {
    const attempt = new NoteSequenceAttempt(['C', 'D']);
    attempt.submit('C');
    expect(attempt.submit('E')).toBe('incorrect');
    expect(attempt.progress).toBe(0);
    expect(attempt.submit('C')).toBe('correct');
  });
});

describe('exercise progression', () => {
  it('orders by level and keeps JSON order within each level', () => {
    const exercises = [exercise(1, 2, 'Level 2'), exercise(2, 1, 'First'), exercise(3, 1, 'Second')];
    expect(orderExercises(exercises).map(({ id }) => id)).toEqual([2, 3, 1]);
  });

  it('selects the first non-completed exercise and returns null when all are done', () => {
    const exercises = [exercise(1, 2, 'Later'), exercise(2, 1, 'First'), exercise(3, 1, 'Second')];
    const results = [{
      exerciseId: '2',
      status: 'completed',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: 1,
    }] as const;
    expect(firstIncompleteExercise(exercises, results)?.id).toBe(3);
    expect(firstIncompleteExercise([exercise(2, 1, 'First')], results)).toBeNull();
  });

  it('unlocks a level only after every exercise in earlier levels is complete', () => {
    const exercises = [
      exercise(1, 1, 'First'),
      exercise(2, 1, 'Second'),
      exercise(3, 2, 'Third'),
    ];
    const firstCompleted = [{
      exerciseId: '1',
      status: 'completed',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: 1,
    }] as const;
    const bothCompleted = [
      ...firstCompleted,
      { exerciseId: '2', status: 'completed', attempts: 1, attemptsInRound: 1, bestAttempts: 1 },
    ] as const;

    expect(isLevelUnlocked(2, exercises, firstCompleted)).toBe(false);
    expect(isLevelUnlocked(2, exercises, bothCompleted)).toBe(true);
  });
});

describe('exerciseStars', () => {
  function result(
    status: ExerciseProgressResult['status'],
    bestAttempts: number | null,
    attemptsInRound = 0,
  ): ExerciseProgressResult {
    return { exerciseId: '1', status, attempts: 3, attemptsInRound, bestAttempts };
  }

  it('gives 3, 2 or 1 stars for a best result of 1, 2 or 3 attempts', () => {
    expect(exerciseStars(result('completed', 1))).toBe(3);
    expect(exerciseStars(result('completed', 2))).toBe(2);
    expect(exerciseStars(result('completed', 3))).toBe(1);
  });

  it('rates the best result, not the attempts used in the current round', () => {
    expect(exerciseStars(result('completed', 1, 3))).toBe(3);
  });

  it('gives no stars before the exercise is completed', () => {
    expect(exerciseStars(undefined)).toBe(0);
    expect(exerciseStars(result('in-progress', null, 2))).toBe(0);
    expect(exerciseStars(result('failed', null, 3))).toBe(0);
  });
});

describe('progress labels', () => {
  it('draws filled and empty stars out of three', () => {
    expect(formatStars(3)).toBe('★★★');
    expect(formatStars(1)).toBe('★☆☆');
    expect(formatStars(0)).toBe('☆☆☆');
  });

  it('uses the singular only for one attempt', () => {
    expect(formatAttempts(1)).toBe('1 attempt');
    expect(formatAttempts(2)).toBe('2 attempts');
    expect(formatAttempts(0)).toBe('0 attempts');
  });
});
