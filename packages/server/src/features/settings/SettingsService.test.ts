import { DEFAULT_PLAYER_SETTINGS, ScaleType, SoundPreset, toSaved } from '@instrument/domain';
import { describe, expect, it } from 'vitest';
import { SettingsService } from './SettingsService';
import { InMemorySettingsRepository } from './testDoubles';

const NOW = new Date('2026-11-29T10:00:00Z');
const CHOSEN = toSaved({
  playWith: 'head',
  hand: 'Left',
  cameraPreview: false,
  pitch: 'F#',
  scale: ScaleType.NATURAL_MINOR,
  layout: 'piano',
  sensitivity: 0.3,
  sound: SoundPreset.GUITAR,
});

function setUp() {
  const repository = new InMemorySettingsRepository();
  return { repository, service: new SettingsService(repository, () => NOW) };
}

describe('SettingsService', () => {
  it('has nothing for an account that never saved settings', async () => {
    const { service } = setUp();
    expect(await service.load('ana')).toBeNull();
  });

  it('saves the settings and gives them back', async () => {
    const { repository, service } = setUp();
    expect(await service.save('ana', CHOSEN)).toBe('saved');
    expect(await service.load('ana')).toEqual(CHOSEN);
    expect(repository.saved.get('ana')?.savedAt).toEqual(NOW);
  });

  it('keeps one set of settings per account: a new save replaces the old one', async () => {
    const { service } = setUp();
    await service.save('ana', CHOSEN);
    await service.save('ana', { ...CHOSEN, hand: 'Right' });
    expect((await service.load('ana'))?.hand).toBe('Right');
  });

  it('keeps each account separate', async () => {
    const { service } = setUp();
    await service.save('ana', CHOSEN);
    expect(await service.load('bia')).toBeNull();
  });

  it.each([
    ['an incomplete body', { hand: 'Left' }],
    ['an unknown layout', { ...CHOSEN, layout: 'single-box' }],
    ['an unknown sound', { ...CHOSEN, sound: 'banjo' }],
    ['an unknown play mode', { ...CHOSEN, playWith: 'foot' }],
    ['a sensitivity above 1', { ...CHOSEN, sensitivity: 2 }],
    ['something that is not an object', 'settings'],
  ])('rejects %s and saves nothing', async (_case, body) => {
    const { repository, service } = setUp();
    expect(await service.save('ana', body)).toBe('invalid');
    expect(repository.saved.size).toBe(0);
  });

  it('gives the default for a stored value the code no longer knows', async () => {
    const { repository, service } = setUp();
    await repository.save('ana', { ...CHOSEN, layout: 'single-box' as never }, NOW);
    expect((await service.load('ana'))?.layout).toBe(DEFAULT_PLAYER_SETTINGS.layout);
  });
});
