import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';
import { createRequireUser } from '../../app';
import type { SessionReader } from '../../shared/auth/CurrentUser';
import { ExerciseProgressController } from './ExerciseProgressController';
import { ExerciseProgressService } from './ExerciseProgressService';
import { InMemoryExerciseProgressRepository } from './testDoubles';

const sessions: SessionReader = {
  async currentUser(token) {
    return token === 'player-token' ? { userId: 'player-1', email: 'player@example.com' } : null;
  },
};
const app = Fastify();
app.register(cookie);
app.decorateRequest('user', null);
new ExerciseProgressController(
  new ExerciseProgressService(new InMemoryExerciseProgressRepository()),
  createRequireUser(sessions),
).register(app);
afterAll(() => app.close());

const auth = { session: 'player-token' };

describe('ExerciseProgressController', () => {
  it('requires a logged-in player to read progress', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/game-progress' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'not-logged-in' });
  });

  it('records a failed attempt for the session owner', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/game-progress/2/attempts',
      cookies: auth,
      payload: { outcome: 'failed' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      exerciseId: '2',
      status: 'in-progress',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: null,
    });
  });

  it('restarts a replay without removing a completed result', async () => {
    const completed = await app.inject({
      method: 'POST',
      url: '/api/game-progress/3/attempts',
      cookies: auth,
      payload: { outcome: 'completed' },
    });
    const restarted = await app.inject({
      method: 'POST',
      url: '/api/game-progress/3/restart',
      cookies: auth,
      payload: {},
    });

    expect(completed.json()).toMatchObject({
      status: 'completed',
      bestAttempts: 1,
    });
    expect(restarted.statusCode).toBe(200);
    expect(restarted.json()).toMatchObject({
      status: 'completed',
      attemptsInRound: 0,
      bestAttempts: 1,
    });
  });

  it('rejects invalid exercise ids and outcomes', async () => {
    const invalidId = await app.inject({
      method: 'POST',
      url: '/api/game-progress/invalid/attempts',
      cookies: auth,
      payload: { outcome: 'failed' },
    });
    const unknownExercise = await app.inject({
      method: 'POST',
      url: '/api/game-progress/999/attempts',
      cookies: auth,
      payload: { outcome: 'failed' },
    });
    const invalidOutcome = await app.inject({
      method: 'POST',
      url: '/api/game-progress/2/attempts',
      cookies: auth,
      payload: { outcome: 'unknown' },
    });
    expect(invalidId.statusCode).toBe(400);
    expect(unknownExercise.statusCode).toBe(404);
    expect(invalidOutcome.statusCode).toBe(400);
  });

  it('rejects restarting an unknown exercise', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/game-progress/999/restart',
      cookies: auth,
      payload: {},
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'exercise-not-found' });
  });
});
