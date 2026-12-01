import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { userOf } from '../../shared/auth/CurrentUser';
import type { SettingsService } from './SettingsService';

/**
 * The HTTP routes for the settings kept in the account (US-E5-07). Both need a logged-in user (requireUser),
 * and the user always comes from the session: there is no user id in the address or the body (US-E2-05).
 */
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly requireUser: preHandlerAsyncHookHandler,
  ) {}

  register(app: FastifyInstance): void {
    // GET /api/settings: the account's settings, or 204 if it has never saved any.
    app.get('/api/settings', { preHandler: this.requireUser }, async (request, reply) => {
      const saved = await this.settings.load(userOf(request).userId);
      if (!saved) return reply.code(204).send();
      return reply.code(200).send(saved);
    });

    // PUT /api/settings: replace the account's settings with the ones in the body.
    app.put(
      '/api/settings',
      {
        preHandler: this.requireUser,
        // Only a size limit here; SettingsService checks every setting with the domain rules.
        schema: { body: { type: 'object', maxProperties: 20 } },
      },
      async (request, reply) => {
        const result = await this.settings.save(userOf(request).userId, request.body);
        if (result === 'invalid') return reply.code(400).send({ error: 'invalid-settings' });
        return reply.code(204).send();
      },
    );
  }
}
