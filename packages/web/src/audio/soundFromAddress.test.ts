import { SoundPreset } from '@instrument/domain';
import { describe, expect, it } from 'vitest';
import { soundFromAddress } from './soundFromAddress';

describe('soundFromAddress', () => {
  it('uses the sound named in the address', () => {
    expect(soundFromAddress('?sound=guitar')).toBe(SoundPreset.GUITAR);
    expect(soundFromAddress('?debug&sound=flute')).toBe(SoundPreset.FLUTE);
  });

  it('uses Soft when there is no sound or it is unknown', () => {
    expect(soundFromAddress('')).toBe(SoundPreset.SOFT);
    expect(soundFromAddress('?sound=banjo')).toBe(SoundPreset.SOFT);
  });
});
