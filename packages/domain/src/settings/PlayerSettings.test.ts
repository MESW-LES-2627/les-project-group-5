import { describe, expect, it } from 'vitest';
import { ScaleType } from '../music/ScaleType';
import { SoundPreset } from '../music/SoundPreset';
import { checkSaved, DEFAULT_PLAYER_SETTINGS, fromSaved, type PlayerSettings, toSaved } from './PlayerSettings';

const CHOSEN: PlayerSettings = {
  hand: 'Left',
  cameraPreview: false,
  pitch: 'F#',
  scale: ScaleType.NATURAL_MINOR,
  layout: 'piano',
  sensitivity: 0.8,
  sound: SoundPreset.GUITAR,
};

describe('toSaved and fromSaved', () => {
  it('turns settings into plain JSON, with the scale and the sound by their ids and a version', () => {
    expect(toSaved(CHOSEN)).toEqual({
      version: 1,
      hand: 'Left',
      cameraPreview: false,
      pitch: 'F#',
      scale: 'natural-minor',
      layout: 'piano',
      sensitivity: 0.8,
      sound: 'guitar',
    });
  });

  it('reads back exactly what was saved, also after going through JSON text', () => {
    expect(fromSaved(JSON.parse(JSON.stringify(toSaved(CHOSEN))))).toEqual(CHOSEN);
  });
});

describe('fromSaved (forgiving)', () => {
  it.each([null, undefined, 'text', 42, []])('gives the defaults for %s', (value) => {
    expect(fromSaved(value)).toEqual(DEFAULT_PLAYER_SETTINGS);
  });

  it('keeps the valid settings and gives the default to each missing or invalid one', () => {
    const settings = fromSaved({ hand: 'Left', pitch: 'H', scale: 'blues', layout: 'single-box', cameraPreview: 'no' });
    expect(settings).toEqual({ ...DEFAULT_PLAYER_SETTINGS, hand: 'Left' });
  });

  it('clamps a sensitivity outside 0..1 and ignores one that is not a number', () => {
    expect(fromSaved({ sensitivity: 9 }).sensitivity).toBe(1);
    expect(fromSaved({ sensitivity: -1 }).sensitivity).toBe(0);
    expect(fromSaved({ sensitivity: 'high' }).sensitivity).toBe(DEFAULT_PLAYER_SETTINGS.sensitivity);
  });

  it('gives Soft to settings saved before the Sound option existed, or with an unknown sound', () => {
    const withoutSound: Record<string, unknown> = { ...toSaved(CHOSEN) };
    delete withoutSound.sound;
    expect(fromSaved(withoutSound)).toEqual({ ...CHOSEN, sound: SoundPreset.SOFT });
    expect(fromSaved({ ...toSaved(CHOSEN), sound: 'banjo' }).sound).toBe(SoundPreset.SOFT);
  });

  it('reads settings saved before the version existed', () => {
    const withoutVersion: Record<string, unknown> = { ...toSaved(CHOSEN) };
    delete withoutVersion.version;
    expect(fromSaved(withoutVersion)).toEqual(CHOSEN);
  });
});

describe('checkSaved (strict, for the server)', () => {
  it('accepts complete, valid settings', () => {
    expect(checkSaved(toSaved(CHOSEN))).toEqual(CHOSEN);
  });

  it.each([
    ['a missing setting', { ...toSaved(CHOSEN), hand: undefined }],
    ['an unknown hand', { ...toSaved(CHOSEN), hand: 'Middle' }],
    ['an unknown pitch', { ...toSaved(CHOSEN), pitch: 'H' }],
    ['an unknown scale', { ...toSaved(CHOSEN), scale: 'blues' }],
    ['the scale name instead of its id', { ...toSaved(CHOSEN), scale: 'Natural minor' }],
    ['an unknown layout', { ...toSaved(CHOSEN), layout: 'single-box' }],
    ['a sensitivity above 1', { ...toSaved(CHOSEN), sensitivity: 1.5 }],
    ['a missing sound', { ...toSaved(CHOSEN), sound: undefined }],
    ['an unknown sound', { ...toSaved(CHOSEN), sound: 'banjo' }],
    ['the sound name instead of its id', { ...toSaved(CHOSEN), sound: 'Guitar' }],
    ['a camera preview that is not true or false', { ...toSaved(CHOSEN), cameraPreview: 'yes' }],
    ['something that is not an object', 'settings'],
  ])('rejects %s', (_case, value) => {
    expect(checkSaved(value)).toBeNull();
  });
});
