import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildIntegrationApp, signUpAndLogIn } from '../../integrationTestApp';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';

// Integration tests: the real settings routes, SettingsService and PostgresSettingsRepository on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

/** Settings as the browser sends them. 0.3 on purpose: a "real" column used to give back 0.30000001192092896 (migration 004). */
const CHOSEN = {
  version: 1,
  playWith: 'head',
  hand: 'Left',
  cameraPreview: false,
  pitch: 'D',
  scale: 'natural-minor',
  layout: 'piano',
  sensitivity: 0.3,
  sound: 'guitar',
};

describe.skipIf(!TEST_DATABASE_URL)('settings routes with a real database', () => {
  let pool: pg.Pool;
  let setup: ReturnType<typeof buildIntegrationApp>;
  let ana: string;

  beforeAll(() => {
    pool = createTestPool();
    setup = buildIntegrationApp(pool);
  });
  beforeEach(async () => {
    await emptyAllTables(pool);
    ana = await signUpAndLogIn(setup.app, setup.emails, 'ana@example.com');
  });
  afterAll(async () => {
    await setup.app.close();
    await pool.end();
  });

  function getSettings(token: string | undefined) {
    return setup.app.inject({ method: 'GET', url: '/api/settings', cookies: token ? { session: token } : {} });
  }

  function putSettings(token: string | undefined, body: object) {
    return setup.app.inject({ method: 'PUT', url: '/api/settings', cookies: token ? { session: token } : {}, payload: body });
  }

  describe('GET /api/settings', () => {
    it('answers 204 for an account that never saved settings', async () => {
      const response = await getSettings(ana);
      expect(response.statusCode).toBe(204);
    });

    it('answers 401 when nobody is logged in', async () => {
      const response = await getSettings(undefined);
      expect(response.statusCode).toBe(401);
    });
  });

  describe('PUT /api/settings', () => {
    it('saves the settings, and GET gives back exactly the same values', async () => {
      const saved = await putSettings(ana, CHOSEN);
      const loaded = await getSettings(ana);

      expect(saved.statusCode).toBe(204);
      expect(loaded.statusCode).toBe(200);
      expect(loaded.json()).toEqual(CHOSEN);
    });

    it('replaces the previous settings instead of adding a second row', async () => {
      await putSettings(ana, CHOSEN);
      await putSettings(ana, { ...CHOSEN, hand: 'Right', layout: 'pad-grid' });

      expect((await getSettings(ana)).json()).toMatchObject({ hand: 'Right', layout: 'pad-grid' });
      const rows = await pool.query('SELECT 1 FROM user_settings');
      expect(rows.rowCount).toBe(1);
    });

    it('rejects a value that does not exist, and keeps the saved settings', async () => {
      await putSettings(ana, CHOSEN);

      const response = await putSettings(ana, { ...CHOSEN, layout: 'guitar' });

      expect(response.statusCode).toBe(400);
      expect((await getSettings(ana)).json()).toEqual(CHOSEN);
    });

    it('rejects an unknown sound id, and keeps the saved settings', async () => {
      await putSettings(ana, CHOSEN);

      const response = await putSettings(ana, { ...CHOSEN, sound: 'banjo' });

      expect(response.statusCode).toBe(400);
      expect((await getSettings(ana)).json()).toEqual(CHOSEN);
    });

    it('answers 401 when nobody is logged in, and saves nothing', async () => {
      const response = await putSettings(undefined, CHOSEN);

      expect(response.statusCode).toBe(401);
      const rows = await pool.query('SELECT 1 FROM user_settings');
      expect(rows.rowCount).toBe(0);
    });
  });

  it("keeps each account's settings apart (US-E2-05)", async () => {
    const bea = await signUpAndLogIn(setup.app, setup.emails, 'bea@example.com');

    await putSettings(ana, CHOSEN);

    expect((await getSettings(bea)).statusCode).toBe(204);
  });
});
