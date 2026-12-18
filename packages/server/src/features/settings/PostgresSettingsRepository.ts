import { SAVED_SETTINGS_VERSION, type SavedSettings } from '@instrument/domain';
import type pg from 'pg';
import type { SettingsRepository } from './SettingsRepository';

interface SettingsRow {
  play_with: SavedSettings['playWith'];
  dominant_hand: SavedSettings['hand'];
  camera_preview: boolean;
  scale_root: SavedSettings['pitch'];
  scale_type: string;
  layout: SavedSettings['layout'];
  sensitivity: number;
  sound: SavedSettings['sound'];
}

/** Stores settings in Postgres (table from migrations/002, values from 004, play_with from 007, sound from 008). */
export class PostgresSettingsRepository implements SettingsRepository {
  constructor(private readonly pool: pg.Pool) {}

  async find(userId: string): Promise<SavedSettings | null> {
    const result = await this.pool.query<SettingsRow>(
      `SELECT play_with, dominant_hand, camera_preview, scale_root, scale_type, layout, sensitivity, sound
       FROM user_settings WHERE user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      version: SAVED_SETTINGS_VERSION,
      playWith: row.play_with,
      hand: row.dominant_hand,
      cameraPreview: row.camera_preview,
      pitch: row.scale_root,
      scale: row.scale_type,
      layout: row.layout,
      sensitivity: row.sensitivity,
      sound: row.sound,
    };
  }

  async save(userId: string, settings: SavedSettings, savedAt: Date): Promise<void> {
    // One row per account: the first save inserts it, the next ones replace its values.
    await this.pool.query(
      `INSERT INTO user_settings
         (user_id, dominant_hand, camera_preview, scale_root, scale_type, layout, sensitivity, sound, updated_at, play_with)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (user_id) DO UPDATE SET
         play_with = EXCLUDED.play_with,
         dominant_hand = EXCLUDED.dominant_hand,
         camera_preview = EXCLUDED.camera_preview,
         scale_root = EXCLUDED.scale_root,
         scale_type = EXCLUDED.scale_type,
         layout = EXCLUDED.layout,
         sensitivity = EXCLUDED.sensitivity,
         sound = EXCLUDED.sound,
         updated_at = EXCLUDED.updated_at`,
      [
        userId,
        settings.hand,
        settings.cameraPreview,
        settings.pitch,
        settings.scale,
        settings.layout,
        settings.sensitivity,
        settings.sound,
        savedAt,
        settings.playWith,
      ],
    );
  }
}
