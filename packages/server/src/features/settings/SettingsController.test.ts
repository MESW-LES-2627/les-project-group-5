import { ScaleType, SoundPreset, toSaved } from '@instrument/domain';
import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';
import { createRequireUser } from '../../app';
import type { SessionReader } from '../../shared/auth/CurrentUser';
import { SettingsController } from './SettingsController';
import { SettingsService } from './SettingsService';
import { InMemorySettingsRepository } from './testDoubles';

// A fake session reader: the token "ana-token" is Ana's session, "bia-token" is Bia's, anything else is no session.
const sessions: SessionReader = {
  currentUser: async (token) =>
    token === 'ana-token' || token === 'bia-token'
      ? { userId: token.replace('-token', ''), email: `${token.replace('-token', '')}@mail.com` }
      : null,
};

const repository = new InMemorySettingsRepository();
const app = Fastify();
app.register(cookie);
app.decorateRequest('user', null);
new SettingsController(new SettingsService(repository), createRequireUser(sessions)).register(app);
afterAll(() => app.close());

const CHOSEN = toSaved({
  playWith: 'head',
  hand: 'Left',
  cameraPreview: false,
  pitch: 'D',
  scale: ScaleType.MAJOR,
  layout: 'piano',
  sensitivity: 0.25,
  sound: SoundPreset.PIANO,
});

function getSettings(token?: string) {
  return app.inject({ method: 'GET', url: '/api/settings', cookies: token ? { session: token } : {} });
}

function putSettings(body: unknown, token?: string) {
  return app.inject({
    method: 'PUT',
    url: '/api/settings',
    payload: body as object,
    cookies: token ? { session: token } : {},
  });
}

describe('GET and PUT /api/settings', () => {
  it('answers 401 to both without a session, and saves nothing', async () => {
    expect((await getSettings()).statusCode).toBe(401);
    expect((await putSettings(CHOSEN)).statusCode).toBe(401);
    expect((await putSettings(CHOSEN, 'stolen-or-made-up')).statusCode).toBe(401);
    expect(repository.saved.size).toBe(0);
  });

  it('answers 204 when the account has never saved settings', async () => {
    const response = await getSettings('bia-token');
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
  });

  it('saves with 204 and gives the settings back with 200', async () => {
    expect((await putSettings(CHOSEN, 'ana-token')).statusCode).toBe(204);
    const response = await getSettings('ana-token');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(CHOSEN);
  });

  it("never shows one account's settings to another", async () => {
    await putSettings(CHOSEN, 'ana-token');
    expect((await getSettings('bia-token')).statusCode).toBe(204);
  });

  it('ignores a user id in the body: the user always comes from the session', async () => {
    await putSettings({ ...CHOSEN, hand: 'Right', userId: 'ana' }, 'bia-token');
    expect((await getSettings('ana-token')).json().hand).toBe('Left');
    expect(repository.saved.has('bia')).toBe(true);
  });

  it('answers 400 to invalid settings', async () => {
    const response = await putSettings({ ...CHOSEN, scale: 'unknown-scale' }, 'ana-token');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid-settings' });
  });

  it('rejects an unknown sound id', async () => {
    const response = await putSettings({ ...CHOSEN, sound: 'banjo' }, 'ana-token');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid-settings' });
  });
});
