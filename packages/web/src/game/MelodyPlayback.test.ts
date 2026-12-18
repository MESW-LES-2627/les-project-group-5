import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scale, ScaleType } from '@instrument/domain';
import { MelodyPlayback } from './MelodyPlayback';
import type { Synth } from '../audio/Synth';

class RecordingSynth implements Synth {
  readonly calls: string[] = [];

  async start(): Promise<void> {
    this.calls.push('start');
  }

  noteOn(frequencyHz: number): void {
    this.calls.push(`noteOn ${frequencyHz}`);
  }

  noteOff(): void {
    this.calls.push('noteOff');
  }

  // These tests don't care which sound is used.
  setPreset(): void {}

  setVolume(volume: number): void {
    this.calls.push(`volume ${volume}`);
  }
}

describe('MelodyPlayback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays each note in order and completes after the final note', async () => {
    vi.useFakeTimers();
    const synth = new RecordingSynth();
    const playback = new MelodyPlayback(synth);
    const notes: Array<number | null> = [];
    const complete = vi.fn();
    const failed = vi.fn();
    const scale = new Scale('C', ScaleType.MAJOR);

    await playback.play(scale, [1, 3], (index) => notes.push(index), complete, failed);

    expect(synth.calls).toEqual(['start', 'volume 0.6', 'noteOn 261.6255653005986']);
    expect(notes).toEqual([0]);
    await vi.advanceTimersByTimeAsync(650);
    expect(synth.calls).toContain(`noteOn ${scale.frequencyOf(3)}`);
    expect(notes).toEqual([0, 1]);
    expect(complete).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(500);

    expect(notes).toEqual([0, 1, null]);
    expect(complete).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
    expect(synth.calls.slice(-2)).toEqual(['noteOff', 'volume 0']);
  });

  it('cancels playback so later notes do not start', async () => {
    vi.useFakeTimers();
    const synth = new RecordingSynth();
    const playback = new MelodyPlayback(synth);
    const complete = vi.fn();
    const failed = vi.fn();

    await playback.play(new Scale('C', ScaleType.MAJOR), [1, 2], vi.fn(), complete, failed);
    playback.cancel();
    await vi.advanceTimersByTimeAsync(1000);

    expect(synth.calls.filter((call) => call.startsWith('noteOn'))).toHaveLength(1);
    expect(complete).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });
});
