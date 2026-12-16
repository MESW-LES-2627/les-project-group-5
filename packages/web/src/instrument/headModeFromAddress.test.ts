import { describe, expect, it } from 'vitest';
import { headModeFromAddress } from './headModeFromAddress';

describe('headModeFromAddress', () => {
  it('turns head mode on with ?play=head', () => {
    expect(headModeFromAddress('?play=head')).toBe(true);
    expect(headModeFromAddress('?sound=flute&play=head')).toBe(true);
  });

  it('plays with the hand otherwise', () => {
    expect(headModeFromAddress('')).toBe(false);
    expect(headModeFromAddress('?play=hand')).toBe(false);
    expect(headModeFromAddress('?debug')).toBe(false);
  });
});
