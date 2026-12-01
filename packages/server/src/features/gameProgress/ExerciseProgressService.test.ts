import { describe, expect, it } from 'vitest';
import { ExerciseProgressService } from './ExerciseProgressService';
import { InMemoryExerciseProgressRepository } from './testDoubles';

describe('ExerciseProgressService', () => {
  it('records failed attempts and marks the exercise failed after three in a round', async () => {
    const service = new ExerciseProgressService(new InMemoryExerciseProgressRepository());

    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'in-progress',
      attempts: 1,
      attemptsInRound: 1,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'in-progress',
      attempts: 2,
      attemptsInRound: 2,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'failed',
      attempts: 3,
      attemptsInRound: 3,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toBeNull();
  });

  it('restarts a failed exercise with a fresh set while preserving the total attempts', async () => {
    const service = new ExerciseProgressService(new InMemoryExerciseProgressRepository());
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await service.recordAttempt('player-1', '1', 'failed');
    }

    expect(await service.restart('player-1', '1')).toMatchObject({
      status: 'in-progress',
      attempts: 3,
      attemptsInRound: 0,
      bestAttempts: null,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'in-progress',
      attempts: 4,
      attemptsInRound: 1,
      bestAttempts: null,
    });
  });

  it('keeps the best completed result when a replay takes fewer attempts', async () => {
    const service = new ExerciseProgressService(new InMemoryExerciseProgressRepository());

    await service.recordAttempt('player-1', '1', 'failed');
    await service.recordAttempt('player-1', '1', 'failed');
    expect(await service.recordAttempt('player-1', '1', 'completed')).toMatchObject({
      status: 'completed',
      attempts: 3,
      attemptsInRound: 3,
      bestAttempts: 3,
    });

    expect(await service.restart('player-1', '1')).toMatchObject({
      status: 'completed',
      attempts: 3,
      attemptsInRound: 0,
      bestAttempts: 3,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'completed',
      attempts: 4,
      attemptsInRound: 1,
      bestAttempts: 3,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'completed',
      attempts: 5,
      attemptsInRound: 2,
      bestAttempts: 3,
    });
    expect(await service.recordAttempt('player-1', '1', 'completed')).toMatchObject({
      status: 'completed',
      attempts: 6,
      attemptsInRound: 3,
      bestAttempts: 3,
    });

    await service.restart('player-1', '1');
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'completed',
      attempts: 7,
      attemptsInRound: 1,
      bestAttempts: 3,
    });
    expect(await service.recordAttempt('player-1', '1', 'completed')).toMatchObject({
      status: 'completed',
      attempts: 8,
      attemptsInRound: 2,
      bestAttempts: 2,
    });
  });

  it('preserves completed status after a replay uses all three attempts', async () => {
    const service = new ExerciseProgressService(new InMemoryExerciseProgressRepository());
    await service.recordAttempt('player-1', '1', 'completed');
    await service.restart('player-1', '1');

    await service.recordAttempt('player-1', '1', 'failed');
    await service.recordAttempt('player-1', '1', 'failed');
    expect(await service.recordAttempt('player-1', '1', 'failed')).toMatchObject({
      status: 'completed',
      attemptsInRound: 3,
      bestAttempts: 1,
    });
    expect(await service.recordAttempt('player-1', '1', 'failed')).toBeNull();
    expect(await service.restart('player-1', '1')).toMatchObject({
      status: 'completed',
      attemptsInRound: 0,
      bestAttempts: 1,
    });
  });

  it('keeps progress separate for different players and exercises', async () => {
    const service = new ExerciseProgressService(new InMemoryExerciseProgressRepository());
    await service.recordAttempt('player-1', '1', 'failed');
    await service.recordAttempt('player-2', '1', 'completed');
    await service.recordAttempt('player-1', '2', 'completed');

    expect(await service.listForUser('player-1')).toEqual([
      { exerciseId: '1', status: 'in-progress', attempts: 1, attemptsInRound: 1, bestAttempts: null },
      { exerciseId: '2', status: 'completed', attempts: 1, attemptsInRound: 1, bestAttempts: 1 },
    ]);
  });
});
