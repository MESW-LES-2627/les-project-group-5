import { checkSaved, fromSaved, toSaved, type SavedSettings } from '@instrument/domain';
import type { SettingsRepository } from './SettingsRepository';

/** The result of saving settings: "invalid" when a setting is missing or has a value that doesn't exist. */
export type SaveSettingsResult = 'saved' | 'invalid';

/**
 * The rules for the settings kept in an account (US-E5-07). Knows nothing about HTTP or the database.
 * It always works on the user id given by the controller, which takes it from the session (US-E2-05).
 */
export class SettingsService {
  constructor(
    private readonly settings: SettingsRepository,
    // The clock is passed in, so tests can check the saved time.
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The account's settings, or null if it has never saved any (the browser then saves its current ones). */
  async load(userId: string): Promise<SavedSettings | null> {
    const saved = await this.settings.find(userId);
    // Read through the domain rules, so a value the code no longer knows comes back as its default.
    return saved ? toSaved(fromSaved(saved)) : null;
  }

  /** Saves the settings sent by the browser. They must be complete and valid: nothing is guessed. */
  async save(userId: string, body: unknown): Promise<SaveSettingsResult> {
    const settings = checkSaved(body);
    if (!settings) return 'invalid';
    await this.settings.save(userId, toSaved(settings), this.now());
    return 'saved';
  }
}
