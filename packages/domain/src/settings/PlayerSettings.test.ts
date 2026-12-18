import { describe, expect, it } from 'vitest';
import { ScaleType } from '../music/ScaleType';
import { checkSaved, DEFAULT_PLAYER_SETTINGS, fromSaved, playingSensitivity, type PlayerSettings, toSaved } from './PlayerSettings';
import { SoundPreset } from '../music/SoundPreset';

const CHOSEN: PlayerSettings = {
  playWith: 'head',
  hand: 'Left',
  cameraPreview: false,
  pitch: 'F#',
  scale: ScaleType.NATURAL_MINOR,
  layout: 'piano',
  sensitivity: 0.8,
  sound: SoundPreset.GUITAR,
};

describe('toSaved and fromSaved', () => {
  it('turns settings into plain JSON, with the scale by its id and a version', () => {
    expect(toSaved(CHOSEN)).toEqual({
      version: 1,
      playWith: 'head',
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

  it.each(ScaleType.ALL.slice(2))('round-trips the %s scale type through saved settings', (scale) => {
    const chosen = { ...CHOSEN, scale };
    const saved = toSaved(chosen);

    expect(fromSaved(JSON.parse(JSON.stringify(saved)))).toEqual(chosen);
    expect(checkSaved(saved)).toEqual(chosen);
  });
});

describe('fromSaved (forgiving)', () => {
  it.each([null, undefined, 'text', 42, []])('gives the defaults for %s', (value) => {
    expect(fromSaved(value)).toEqual(DEFAULT_PLAYER_SETTINGS);
  });

  it('keeps the valid settings and gives the default to each missing or invalid one', () => {
    const settings = fromSaved({
      hand: 'Left',
      pitch: 'H',
      scale: 'unknown-scale',
      layout: 'single-box',
      cameraPreview: 'no',
    });
    expect(settings).toEqual({ ...DEFAULT_PLAYER_SETTINGS, hand: 'Left' });
  });

  it('uses Soft when the saved sound is missing or invalid', () => {
    expect(fromSaved({}).sound).toBe(SoundPreset.SOFT);
    expect(fromSaved({ sound: 'banjo' }).sound).toBe(SoundPreset.SOFT);
  });

  it('clamps a sensitivity outside 0..1 and ignores one that is not a number', () => {
    expect(fromSaved({ sensitivity: 9 }).sensitivity).toBe(1);
    expect(fromSaved({ sensitivity: -1 }).sensitivity).toBe(0);
    expect(fromSaved({ sensitivity: 'high' }).sensitivity).toBe(DEFAULT_PLAYER_SETTINGS.sensitivity);
  });

  it('plays with the hand when the saved settings are from before head mode (no playWith)', () => {
    const beforeHeadMode: Record<string, unknown> = { ...toSaved(CHOSEN) };
    delete beforeHeadMode.playWith;
    expect(fromSaved(beforeHeadMode)).toEqual({ ...CHOSEN, playWith: 'hand' });
  });

  it('plays with the hand when playWith is unknown', () => {
    expect(fromSaved({ playWith: 'foot' }).playWith).toBe('hand');
  });

  it('starts new players with the hand', () => {
    expect(DEFAULT_PLAYER_SETTINGS.playWith).toBe('hand');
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
    ['a missing playWith', { ...toSaved(CHOSEN), playWith: undefined }],
    ['an unknown playWith', { ...toSaved(CHOSEN), playWith: 'foot' }],
    ['an unknown pitch', { ...toSaved(CHOSEN), pitch: 'H' }],
    ['an unknown scale', { ...toSaved(CHOSEN), scale: 'unknown-scale' }],
    ['the scale name instead of its id', { ...toSaved(CHOSEN), scale: 'Natural minor' }],
    ['an unknown layout', { ...toSaved(CHOSEN), layout: 'single-box' }],
    ['a sensitivity above 1', { ...toSaved(CHOSEN), sensitivity: 1.5 }],
    ['a camera preview that is not true or false', { ...toSaved(CHOSEN), cameraPreview: 'yes' }],
    ['an unknown sound', { ...toSaved(CHOSEN), sound: 'banjo' }],
    ['something that is not an object', 'settings'],
  ])('rejects %s', (_case, value) => {
    expect(checkSaved(value)).toBeNull();
  });
});

describe('playingSensitivity', () => {
  it('uses the chosen sensitivity when playing with the head', () => {
    expect(playingSensitivity({ playWith: 'head', sensitivity: 0.8 })).toBe(0.8);
  });

  it('uses the default sensitivity when playing with the hand, whatever was chosen for the head', () => {
    expect(playingSensitivity({ playWith: 'hand', sensitivity: 0.8 })).toBe(DEFAULT_PLAYER_SETTINGS.sensitivity);
    expect(playingSensitivity({ playWith: 'hand', sensitivity: 0 })).toBe(0.5);
  });
});
