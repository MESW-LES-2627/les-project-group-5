import { SoundPreset } from '@instrument/domain';

/**
 * The sound chosen with `?sound=<id>` in the address (for example `?sound=piano`), or Soft.
 * Only for trying the sounds of US-E7-01 until the Sound option in Settings (US-E7-02) replaces it.
 */
export function soundFromAddress(search: string): SoundPreset {
  return SoundPreset.fromId(new URLSearchParams(search).get('sound')) ?? SoundPreset.SOFT;
}
