import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { userOf } from '../../shared/auth/CurrentUser';
import type { ExerciseProgressService } from './ExerciseProgressService';

interface ExerciseParams {
  exerciseId: string;
}

interface AttemptBody {
  outcome: 'completed' | 'failed';
}

/** Authenticated HTTP endpoints for loading and updating a player's exercise results. */
export class ExerciseProgressController {
  constructor(
    private readonly service: ExerciseProgressService,
    private readonly requireUser: preHandlerAsyncHookHandler,
  ) {}

  register(app: FastifyInstance): void {
    app.get('/api/game-progress', { preHandler: this.requireUser }, async (request, reply) => {
      const results = await this.service.listForUser(userOf(request).userId);
      return reply.code(200).send({ results });
    });

    app.post<{ Params: ExerciseParams; Body: AttemptBody }>(
      '/api/game-progress/:exerciseId/attempts',
      {
        preHandler: this.requireUser,
        schema: {
          params: {
            type: 'object',
            properties: { exerciseId: { type: 'string', pattern: '^[1-9][0-9]*$', maxLength: 20 } },
            required: ['exerciseId'],
            additionalProperties: false,
          },
          body: {
            type: 'object',
            properties: { outcome: { type: 'string', enum: ['completed', 'failed'] } },
            required: ['outcome'],
            additionalProperties: false,
          },
        },
      },
      async (request, reply) => {
        if (!this.service.isKnownExercise(request.params.exerciseId)) {
          return reply.code(404).send({ error: 'exercise-not-found' });
        }
        const result = await this.service.recordAttempt(
          userOf(request).userId,
          request.params.exerciseId,
          request.body.outcome,
        );
        if (!result) return reply.code(409).send({ error: 'exercise-not-active' });
        return reply.code(200).send(result);
      },
    );

    app.post<{ Params: ExerciseParams }>(
      '/api/game-progress/:exerciseId/restart',
      {
        preHandler: this.requireUser,
        schema: {
          params: {
            type: 'object',
            properties: { exerciseId: { type: 'string', pattern: '^[1-9][0-9]*$', maxLength: 20 } },
            required: ['exerciseId'],
            additionalProperties: false,
          },
        },
      },
      async (request, reply) => {
        if (!this.service.isKnownExercise(request.params.exerciseId)) {
          return reply.code(404).send({ error: 'exercise-not-found' });
        }
        const result = await this.service.restart(userOf(request).userId, request.params.exerciseId);
        if (!result) return reply.code(409).send({ error: 'exercise-not-restartable' });
        return reply.code(200).send(result);
      },
    );
  }
}
