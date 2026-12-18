import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_SETTINGS, ScaleType, type PlayerSettings } from '@instrument/domain';
import type { LoadSettingsAnswer } from '../api/ApiClient';
import type { SettingsStorage } from './SettingsStorage';
import { SettingsStore } from './SettingsStore';
import { SAVE_DELAY_MS, SettingsSync, type Schedule, type SettingsApi } from './SettingsSync';

class MemoryStorage implements SettingsStorage {
  value: string | null = null;
  load() {
    return this.value;
  }

  save(value: string) {
    this.value = value;
  }
}

/** A fake clock: timers only run when the test calls runTimers(). */
class FakeClock {
  private timers: { run: () => void; delayMs: number }[] = [];
  readonly schedule: Schedule = (run, delayMs) => {
    const timer = { run, delayMs };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  };

  get pending(): number {
    return this.timers.length;
  }

  runTimers(): void {
    const due = this.timers;
    this.timers = [];
    for (const timer of due) timer.run();
  }
}

/** A fake server: remembers what was saved and answers loads with what the test chose. */
class FakeApi implements SettingsApi {
  loadAnswer: LoadSettingsAnswer = { kind: 'none' };
  saveWorks = true;
  readonly saved: PlayerSettings[] = [];
  private releaseLoad: (() => void) | null = null;
  holdLoad = false;

  async loadSettings(): Promise<LoadSettingsAnswer> {
    if (this.holdLoad) await new Promise<void>((resolve) => (this.releaseLoad = resolve));
    return this.loadAnswer;
  }

  async saveSettings(settings: PlayerSettings): Promise<boolean> {
    if (this.saveWorks) this.saved.push(settings);
    return this.saveWorks;
  }

  finishLoad(): void {
    this.releaseLoad?.();
  }
}

const ACCOUNT_SETTINGS: PlayerSettings = {
  playWith: 'head',
  hand: 'Left',
  cameraPreview: false,
  pitch: 'F#',
  scale: ScaleType.NATURAL_MINOR,
  layout: 'piano',
  sensitivity: 0.3,
  sound: DEFAULT_PLAYER_SETTINGS.sound,
};

/** Lets pending promises (the fake server's answers) finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setUp() {
  const store = new SettingsStore(new MemoryStorage());
  const api = new FakeApi();
  const clock = new FakeClock();
  const saveProblem = vi.fn<(visible: boolean) => void>();
  const sync = new SettingsSync(store, api, saveProblem, clock.schedule);
  return { store, api, clock, saveProblem, sync };
}

describe('SettingsSync on login', () => {
  it('applies the settings saved in the account', async () => {
    const { store, api, sync } = setUp();
    api.loadAnswer = { kind: 'found', settings: ACCOUNT_SETTINGS };

    await sync.start();

    expect(store.settings).toEqual(ACCOUNT_SETTINGS);
  });

  it('does not save back the settings it just loaded', async () => {
    const { api, clock, sync } = setUp();
    api.loadAnswer = { kind: 'found', settings: ACCOUNT_SETTINGS };

    await sync.start();

    expect(clock.pending).toBe(0);
    expect(api.saved).toEqual([]);
  });

  it('saves the current settings on the first login, when the account has none', async () => {
    const { store, api, sync } = setUp();
    store.setHand('Left');

    await sync.start();

    expect(api.saved).toEqual([store.settings]);
  });

  it('keeps the current settings when loading fails', async () => {
    const { store, api, sync } = setUp();
    store.setPitch('D');
    api.loadAnswer = { kind: 'failed' };

    await sync.start();

    expect(store.pitch).toBe('D');
    expect(api.saved).toEqual([]);
  });

  it('saves everything on the next change after a failed load', async () => {
    const { store, api, clock, sync } = setUp();
    api.loadAnswer = { kind: 'failed' };
    await sync.start();

    store.setPitch('D');
    clock.runTimers();
    await settle();

    expect(api.saved).toEqual([{ ...DEFAULT_PLAYER_SETTINGS, pitch: 'D' }]);
  });
});

describe('SettingsSync after a change', () => {
  it('waits a moment, then saves once for several quick changes', async () => {
    const { store, api, clock, sync } = setUp();
    await sync.start();
    api.saved.length = 0;

    store.setSensitivity(0.6);
    store.setSensitivity(0.7);
    store.setSensitivity(0.8);
    expect(api.saved).toEqual([]);
    expect(clock.pending).toBe(1);

    clock.runTimers();
    await settle();

    expect(api.saved).toEqual([{ ...DEFAULT_PLAYER_SETTINGS, sensitivity: 0.8 }]);
  });

  it('uses a short delay', () => {
    expect(SAVE_DELAY_MS).toBe(500);
  });

  it('shows a message when saving fails, and hides it when the next change is saved', async () => {
    const { store, api, clock, saveProblem, sync } = setUp();
    await sync.start();

    api.saveWorks = false;
    store.setHand('Left');
    clock.runTimers();
    await settle();
    expect(saveProblem).toHaveBeenLastCalledWith(true);
    expect(store.hand).toBe('Left');

    api.saveWorks = true;
    store.setPitch('D');
    clock.runTimers();
    await settle();
    expect(saveProblem).toHaveBeenLastCalledWith(false);
    expect(api.saved.at(-1)).toEqual({ ...DEFAULT_PLAYER_SETTINGS, hand: 'Left', pitch: 'D' });
  });
});

describe('SettingsSync on logout', () => {
  it('does not save the defaults when the settings are reset after stop', async () => {
    const { store, api, clock, sync } = setUp();
    await sync.start();
    store.setHand('Left');
    api.saved.length = 0;

    sync.stop();
    store.reset();
    clock.runTimers();
    await settle();

    expect(clock.pending).toBe(0);
    expect(api.saved).toEqual([]);
  });

  it('hides the message', async () => {
    const { saveProblem, sync } = setUp();
    await sync.start();
    sync.stop();
    expect(saveProblem).toHaveBeenLastCalledWith(false);
  });

  it('ignores settings that arrive after logging out', async () => {
    const { store, api, sync } = setUp();
    api.loadAnswer = { kind: 'found', settings: ACCOUNT_SETTINGS };
    api.holdLoad = true;

    const starting = sync.start();
    await settle();
    sync.stop();
    api.finishLoad();
    await starting;

    expect(store.settings).toEqual(DEFAULT_PLAYER_SETTINGS);
  });

  it('does not save changes made as a guest', async () => {
    const { store, api, clock, sync } = setUp();
    await sync.start();
    sync.stop();
    api.saved.length = 0;

    store.setHand('Left');

    expect(clock.pending).toBe(0);
    expect(api.saved).toEqual([]);
  });
});
