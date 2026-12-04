import { ScaleType } from '@instrument/domain';
import { describe, expect, it } from 'vitest';
import {
  firstIncompleteExercise,
  isLevelUnlocked,
  NoteSequenceAttempt,
  orderExercises,
} from './GameProgress';
import type { GameExercise } from './exerciseData';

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
