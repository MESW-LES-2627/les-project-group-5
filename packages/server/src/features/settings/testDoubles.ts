import type { SavedSettings } from '@instrument/domain';
import type { SettingsRepository } from './SettingsRepository';
import { SettingsService } from './SettingsService';

/** Keeps settings in memory, one set per user, like the user_settings table. */
export class InMemorySettingsRepository implements SettingsRepository {
  readonly saved = new Map<string, { settings: SavedSettings; savedAt: Date }>();

  async find(userId: string): Promise<SavedSettings | null> {
    return this.saved.get(userId)?.settings ?? null;
  }

  async save(userId: string, settings: SavedSettings, savedAt: Date): Promise<void> {
    this.saved.set(userId, { settings, savedAt });
  }
}

/** The settings part of buildApp's dependencies, built only from fakes, for tests of other routes. */
export function fakeSettingsDependencies() {
  return { settings: new SettingsService(new InMemorySettingsRepository()) };
}
