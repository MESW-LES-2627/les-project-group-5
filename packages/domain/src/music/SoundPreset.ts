/** The basic wave shapes a synth can make. The shape gives the sound its colour (timbre). */
export type Waveform = 'sine' | 'triangle' | 'square' | 'sawtooth';

/** Everything that describes a preset, given once when it is created. */
interface SoundPresetSettings {
  id: string;
  name: string;
  waveform: Waveform;
  gain: number;
  filterStartHz: number;
  filterEndHz: number;
  attackSeconds: number;
  decaySeconds: number;
  sustainLevel: number;
  releaseSeconds: number;
}

/**
 * A sound the player can choose (US-E7-01), described as plain numbers, so it can be tested and saved.
 * Only the synth in the web package turns these numbers into real audio.
 *
 * How a note uses them, over time:
 * - Attack: the note grows from silence to full volume.
 * - Decay: it then falls to the sustain level, quickly at first and then slowly, like a real instrument.
 * - Sustain: the level it keeps while the hand stays open. 1 holds the note (flute, strings);
 *   0 lets it fade out on its own even with the hand open (piano, guitar), because those are struck once.
 * - Release: when the hand closes, the note fades to silence in this time.
 * The filter removes the high frequencies above a cutoff: a lower cutoff gives a darker sound.
 * It moves from filterStartHz to filterEndHz during the decay, so a struck note starts bright and gets darker.
 */
export class SoundPreset {
  /** Today's sound, and the default: a soft, round tone that holds while the hand is open. */
  static readonly SOFT = new SoundPreset({
    id: 'soft',
    name: 'Soft',
    waveform: 'triangle',
    gain: 1,
    filterStartHz: 3000,
    filterEndHz: 3000,
    attackSeconds: 0.01,
    decaySeconds: 0,
    sustainLevel: 1,
    releaseSeconds: 0.05,
  });

  /** Struck once, then fades on its own, getting darker as it fades. */
  static readonly PIANO = new SoundPreset({
    id: 'piano',
    name: 'Piano',
    waveform: 'triangle',
    gain: 1,
    filterStartHz: 5000,
    filterEndHz: 1500,
    attackSeconds: 0.005,
    decaySeconds: 1.5,
    sustainLevel: 0,
    releaseSeconds: 0.08,
  });

  /** Plucked: brighter and shorter than the piano. */
  static readonly GUITAR = new SoundPreset({
    id: 'guitar',
    name: 'Guitar',
    waveform: 'sawtooth',
    gain: 1,
    filterStartHz: 4000,
    filterEndHz: 800,
    attackSeconds: 0.005,
    decaySeconds: 1.2,
    sustainLevel: 0,
    releaseSeconds: 0.08,
  });

  /** A pure, smooth tone with a soft start, held while the hand is open. */
  static readonly FLUTE = new SoundPreset({
    id: 'flute',
    name: 'Flute',
    waveform: 'sine',
    gain: 0.85,
    filterStartHz: 4000,
    filterEndHz: 4000,
    attackSeconds: 0.08,
    decaySeconds: 0,
    sustainLevel: 1,
    releaseSeconds: 0.15,
  });

  /** A rich tone that swells in slowly and fades out slowly, held while the hand is open. */
  static readonly STRINGS = new SoundPreset({
    id: 'strings',
    name: 'Strings',
    waveform: 'sawtooth',
    gain: 1,
    filterStartHz: 2500,
    filterEndHz: 2500,
    attackSeconds: 0.15,
    decaySeconds: 0,
    sustainLevel: 1,
    releaseSeconds: 0.3,
  });

  /** Every sound, in the order they are shown. Add new sounds here. */
  static readonly ALL: readonly SoundPreset[] = [
    SoundPreset.SOFT,
    SoundPreset.PIANO,
    SoundPreset.GUITAR,
    SoundPreset.FLUTE,
    SoundPreset.STRINGS,
  ];

  /** A fixed id for saving the sound (in a cookie or the database). Never change it, or saved sounds are lost. */
  readonly id: string;
  /** The name shown to people. It can change freely because nothing is saved by it. */
  readonly name: string;
  readonly waveform: Waveform;
  /** The note's peak level, from 0 to 1. Lets loud wave shapes (sawtooth) sound as loud as soft ones (sine). */
  readonly gain: number;
  readonly filterStartHz: number;
  readonly filterEndHz: number;
  readonly attackSeconds: number;
  /** 0 when the note goes straight to the sustain level and stays there. */
  readonly decaySeconds: number;
  /** From 0 to 1, a fraction of the gain. */
  readonly sustainLevel: number;
  readonly releaseSeconds: number;

  private constructor(settings: SoundPresetSettings) {
    this.id = settings.id;
    this.name = settings.name;
    this.waveform = settings.waveform;
    this.gain = settings.gain;
    this.filterStartHz = settings.filterStartHz;
    this.filterEndHz = settings.filterEndHz;
    this.attackSeconds = settings.attackSeconds;
    this.decaySeconds = settings.decaySeconds;
    this.sustainLevel = settings.sustainLevel;
    this.releaseSeconds = settings.releaseSeconds;
  }

  /** True for sounds that are struck once and fade out on their own, even while the hand stays open. */
  get fadesOnItsOwn(): boolean {
    return this.sustainLevel === 0;
  }

  /** Finds a sound by its id, or returns undefined if the id is unknown. */
  static fromId(id: unknown): SoundPreset | undefined {
    return SoundPreset.ALL.find((preset) => preset.id === id);
  }
}
