import type { SavedSettings } from '@instrument/domain';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, createTestPool, emptyAllTables } from '../../shared/database/testDatabase';
import { PostgresSettingsRepository } from './PostgresSettingsRepository';

// Integration tests: every method of PostgresSettingsRepository, with its real SQL on a real Postgres.
// Skipped without TEST_DATABASE_URL (see "Integration tests" in docs/developer-guide.md).

const CHOSEN: SavedSettings = {
  version: 1,
  hand: 'Left',
  cameraPreview: false,
  pitch: 'D',
  scale: 'natural-minor',
  layout: 'piano',
  sensitivity: 0.3,
};
const savedAt = new Date('2026-12-01T12:00:00Z');

describe.skipIf(!TEST_DATABASE_URL)('PostgresSettingsRepository', () => {
  let pool: pg.Pool;
  let settings: PostgresSettingsRepository;
  let userId: string;

  beforeAll(() => {
    pool = createTestPool();
    settings = new PostgresSettingsRepository(pool);
  });
  // Every test starts with one account. Settings point at an account, so it must exist.
  beforeEach(async () => {
    await emptyAllTables(pool);
    const user = await pool.query<{ id: string }>(
      "INSERT INTO users (email, password_hash) VALUES ('ana@example.com', 'hash') RETURNING id",
    );
    userId = user.rows[0].id;
  });
  afterAll(() => pool.end());

  describe('find', () => {
    it('returns null for an account that never saved settings', async () => {
      expect(await settings.find(userId)).toBeNull();
    });
  });

  describe('save', () => {
    it('stores every value, and find gives them back unchanged', async () => {
      await settings.save(userId, CHOSEN, savedAt);

      expect(await settings.find(userId)).toEqual(CHOSEN);
      const row = await pool.query('SELECT updated_at FROM user_settings');
      expect(row.rows[0].updated_at).toEqual(savedAt);
    });

    it('replaces the previous settings of the same account', async () => {
      await settings.save(userId, CHOSEN, savedAt);
      await settings.save(userId, { ...CHOSEN, pitch: 'F#', scale: 'major', sensitivity: 1 }, savedAt);

      expect(await settings.find(userId)).toEqual({ ...CHOSEN, pitch: 'F#', scale: 'major', sensitivity: 1 });
    });

    it.each([
      'dorian',
      'phrygian',
      'lydian',
      'mixolydian',
      'locrian',
      'harmonic-minor',
      'melodic-minor',
      'major-pentatonic',
      'minor-pentatonic',
      'blues',
    ])('stores and reads back the %s scale type', async (scale) => {
      const chosen = { ...CHOSEN, scale };
      await settings.save(userId, chosen, savedAt);

      expect(await settings.find(userId)).toEqual(chosen);
    });

    it('is refused by the database for a value the migrations do not allow', async () => {
      // The service checks values first; this proves the table's CHECK rules are a second guard.
      await expect(settings.save(userId, { ...CHOSEN, layout: 'guitar' as SavedSettings['layout'] }, savedAt))
        .rejects.toThrow(/user_settings_layout_check/);
    });
  });
});
