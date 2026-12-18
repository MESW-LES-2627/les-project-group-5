import { describe, expect, it } from 'vitest';
import { ScaleType } from './ScaleType';

// These tests make sure each scale type contains the semitone steps needed
// to map the instrument's eight degrees from the root.
describe('ScaleType', () => {
  it('has 8 intervals for each type, starting at the root (0)', () => {
    for (const type of ScaleType.ALL) {
      expect(type.intervals).toHaveLength(8);
      expect(type.intervals[0]).toBe(0);
    }
  });

  // Check the exact semitone distance from the root for each degree.
  it('uses the defined intervals for every scale', () => {
    const expectedIntervals = [
      [0, 2, 4, 5, 7, 9, 11, 12],
      [0, 2, 3, 5, 7, 8, 10, 12],
      [0, 2, 3, 5, 7, 9, 10, 12],
      [0, 1, 3, 5, 7, 8, 10, 12],
      [0, 2, 4, 6, 7, 9, 11, 12],
      [0, 2, 4, 5, 7, 9, 10, 12],
      [0, 1, 3, 5, 6, 8, 10, 12],
      [0, 2, 3, 5, 7, 8, 11, 12],
      [0, 2, 3, 5, 7, 9, 11, 12],
      [0, 2, 4, 7, 9, 12, 14, 16],
      [0, 3, 5, 7, 10, 12, 15, 17],
      [0, 3, 5, 6, 7, 10, 12, 15],
    ];

    expect(ScaleType.ALL.map((type) => type.intervals)).toEqual(expectedIntervals);
  });

  it('keeps scale ids and labels in the supported order', () => {
    expect(ScaleType.ALL.map((type) => [type.id, type.name])).toEqual([
      ['major', 'Major (Ionian)'],
      ['natural-minor', 'Natural minor (Aeolian)'],
      ['dorian', 'Dorian'],
      ['phrygian', 'Phrygian'],
      ['lydian', 'Lydian'],
      ['mixolydian', 'Mixolydian'],
      ['locrian', 'Locrian'],
      ['harmonic-minor', 'Harmonic minor'],
      ['melodic-minor', 'Melodic minor'],
      ['major-pentatonic', 'Major pentatonic'],
      ['minor-pentatonic', 'Minor pentatonic'],
      ['blues', 'Blues'],
    ]);
  });

  // The id is what gets saved, so every scale needs its own and must be found by it.
  it('finds each scale by its id and returns undefined for an unknown id', () => {
    for (const type of ScaleType.ALL) {
      expect(ScaleType.fromId(type.id)).toBe(type);
    }
    expect(ScaleType.fromId('Major')).toBeUndefined();
    expect(ScaleType.fromId(42)).toBeUndefined();
  });
});
