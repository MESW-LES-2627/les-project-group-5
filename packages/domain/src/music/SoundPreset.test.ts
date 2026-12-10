import { describe, expect, it } from 'vitest';
import { SoundPreset } from './SoundPreset';

describe('SoundPreset', () => {
  it('offers Soft (the default) and the four new sounds, in this order', () => {
    expect(SoundPreset.ALL.map((preset) => preset.name)).toEqual(['Soft', 'Piano', 'Guitar', 'Flute', 'Strings']);
  });

  // The id is what gets saved, so every sound needs its own and must be found by it.
  it('finds each sound by its id and returns undefined for an unknown id', () => {
    const ids = SoundPreset.ALL.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const preset of SoundPreset.ALL) {
      expect(SoundPreset.fromId(preset.id)).toBe(preset);
    }
    expect(SoundPreset.fromId('Piano')).toBeUndefined();
    expect(SoundPreset.fromId(42)).toBeUndefined();
  });

  it('keeps Soft exactly like the sound before this story', () => {
    expect(SoundPreset.SOFT).toMatchObject({
      waveform: 'triangle',
      gain: 1,
      filterStartHz: 3000,
      filterEndHz: 3000,
      attackSeconds: 0.01,
      sustainLevel: 1,
      releaseSeconds: 0.05,
    });
  });

  // US-E7-01: Piano and Guitar fade out within about 1-2 s; Flute and Strings hold while the hand is open.
  it('lets Piano and Guitar fade on their own within 2 s, and holds Soft, Flute and Strings', () => {
    for (const preset of [SoundPreset.PIANO, SoundPreset.GUITAR]) {
      expect(preset.fadesOnItsOwn).toBe(true);
      expect(preset.decaySeconds).toBeGreaterThanOrEqual(1);
      expect(preset.decaySeconds).toBeLessThanOrEqual(2);
    }
    for (const preset of [SoundPreset.SOFT, SoundPreset.FLUTE, SoundPreset.STRINGS]) {
      expect(preset.fadesOnItsOwn).toBe(false);
      expect(preset.sustainLevel).toBe(1);
    }
  });

  // Closing the hand must stop the note quickly, so no release is long enough to sound like a delay.
  it('only uses levels from 0 to 1 and short fades', () => {
    for (const preset of SoundPreset.ALL) {
      expect(preset.gain).toBeGreaterThan(0);
      expect(preset.gain).toBeLessThanOrEqual(1);
      expect(preset.sustainLevel).toBeGreaterThanOrEqual(0);
      expect(preset.sustainLevel).toBeLessThanOrEqual(1);
      expect(preset.attackSeconds).toBeGreaterThan(0);
      expect(preset.releaseSeconds).toBeGreaterThan(0);
      expect(preset.releaseSeconds).toBeLessThanOrEqual(0.3);
    }
  });
});
