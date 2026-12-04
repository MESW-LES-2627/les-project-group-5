import type { ApiClient } from '../api/ApiClient';
import type { SettingsStore } from './SettingsStore';

/** How long to wait after the last change before saving, so dragging a slider sends one request, not fifty. */
export const SAVE_DELAY_MS = 500;

/** The two server calls the sync needs (a fake in the tests). */
export type SettingsApi = Pick<ApiClient, 'loadSettings' | 'saveSettings'>;

/** Starts a timer and returns a function that cancels it (a fake clock in the tests). */
export type Schedule = (run: () => void, delayMs: number) => () => void;

const realSchedule: Schedule = (run, delayMs) => {
  const timer = setTimeout(run, delayMs);
  return () => clearTimeout(timer);
};

/**
 * Keeps a logged-in player's settings in their account (US-E5-07).
 * On login it loads the saved settings, or saves the current ones on the first login (US-E1-04).
 * Then every change is saved automatically. If a save fails, the setting still applies on the page,
 * the player is told (NFR-11), and the next change tries again.
 */
export class SettingsSync {
  private unsubscribe: (() => void) | null = null;
  private cancelSave: (() => void) | null = null;
  /** Grows on every start and stop, so an answer from an earlier login is ignored. */
  private generation = 0;
  /** True while settings from the account are being applied: those changes must not be saved back. */
  private applying = false;

  constructor(
    private readonly store: SettingsStore,
    private readonly api: SettingsApi,
    private readonly showSaveProblem: (visible: boolean) => void,
    private readonly schedule: Schedule = realSchedule,
  ) {}

  /** Call when the player logs in, or when the page opens with a logged-in player. */
  async start(): Promise<void> {
    this.stop();
    const generation = this.generation;
    this.unsubscribe = this.store.subscribeChanges(() => this.changed());

    const answer = await this.api.loadSettings();
    if (generation !== this.generation) return;
    if (answer.kind === 'found') {
      this.applying = true;
      try {
        this.store.apply(answer.settings);
      } finally {
        this.applying = false;
      }
    } else if (answer.kind === 'none') {
      // First login: the account keeps the settings the player is using now.
      await this.save(generation);
    }
    // If loading failed, the player keeps the current settings, and the next change saves them all.
  }

  /** Call when the player logs out, before the settings go back to the defaults, so those are not saved. */
  stop(): void {
    this.generation++;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.cancelSave?.();
    this.cancelSave = null;
    this.showSaveProblem(false);
  }

  private changed(): void {
    if (this.applying) return;
    this.cancelSave?.();
    const generation = this.generation;
    this.cancelSave = this.schedule(() => {
      this.cancelSave = null;
      void this.save(generation);
    }, SAVE_DELAY_MS);
  }

  private async save(generation: number): Promise<void> {
    const saved = await this.api.saveSettings(this.store.settings);
    if (generation === this.generation) this.showSaveProblem(!saved);
  }
}
