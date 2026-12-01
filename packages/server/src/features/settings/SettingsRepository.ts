import type { SavedSettings } from '@instrument/domain';

/**
 * Stores one set of settings per account (US-E5-07). The service depends on this interface,
 * so its tests use an in-memory fake (see PostgresSettingsRepository for the real one).
 */
export interface SettingsRepository {
  /** The account's saved settings, or null if it has never saved any. */
  find(userId: string): Promise<SavedSettings | null>;

  /** Saves the account's settings, replacing the previous ones. */
  save(userId: string, settings: SavedSettings, savedAt: Date): Promise<void>;
}
