/**
 * Describes a scale pattern, such as major or natural minor.
 * A scale is a set of notes played in order. The intervals below say how far
 * each note is from the starting note (the root), measured in semitones.
 * A semitone is the distance from one piano key to the next, including black keys.
 */

export class ScaleType {
  /**
   * The major pattern: distances from the root for each note, ending at the root one octave higher.
   * This corresponds to the white keys of the piano.
   */
  static readonly MAJOR = new ScaleType('major', 'Major (Ionian)', [0, 2, 4, 5, 7, 9, 11, 12]);

  /**
   * The natural minor pattern uses different distances, which gives it a different sound.
   * Some correspond to the white keys, some to the black keys of the piano.
   */
  static readonly NATURAL_MINOR = new ScaleType(
    'natural-minor',
    'Natural minor (Aeolian)',
    [0, 2, 3, 5, 7, 8, 10, 12],
  );

  static readonly DORIAN = new ScaleType('dorian', 'Dorian', [0, 2, 3, 5, 7, 9, 10, 12]);
  static readonly PHRYGIAN = new ScaleType('phrygian', 'Phrygian', [0, 1, 3, 5, 7, 8, 10, 12]);
  static readonly LYDIAN = new ScaleType('lydian', 'Lydian', [0, 2, 4, 6, 7, 9, 11, 12]);
  static readonly MIXOLYDIAN = new ScaleType('mixolydian', 'Mixolydian', [0, 2, 4, 5, 7, 9, 10, 12]);
  static readonly LOCRIAN = new ScaleType('locrian', 'Locrian', [0, 1, 3, 5, 6, 8, 10, 12]);

  static readonly HARMONIC_MINOR = new ScaleType(
    'harmonic-minor',
    'Harmonic minor',
    [0, 2, 3, 5, 7, 8, 11, 12],
  );

  static readonly MELODIC_MINOR = new ScaleType(
    'melodic-minor',
    'Melodic minor',
    [0, 2, 3, 5, 7, 9, 11, 12],
  );

  static readonly MAJOR_PENTATONIC = new ScaleType(
    'major-pentatonic',
    'Major pentatonic',
    [0, 2, 4, 7, 9, 12, 14, 16],
  );

  static readonly MINOR_PENTATONIC = new ScaleType(
    'minor-pentatonic',
    'Minor pentatonic',
    [0, 3, 5, 7, 10, 12, 15, 17],
  );

  static readonly BLUES = new ScaleType('blues', 'Blues', [0, 3, 5, 6, 7, 10, 12, 15]);

  /** Every scale type. Add new scales here. */
  static readonly ALL: readonly ScaleType[] = [
    ScaleType.MAJOR,
    ScaleType.NATURAL_MINOR,
    ScaleType.DORIAN,
    ScaleType.PHRYGIAN,
    ScaleType.LYDIAN,
    ScaleType.MIXOLYDIAN,
    ScaleType.LOCRIAN,
    ScaleType.HARMONIC_MINOR,
    ScaleType.MELODIC_MINOR,
    ScaleType.MAJOR_PENTATONIC,
    ScaleType.MINOR_PENTATONIC,
    ScaleType.BLUES,
  ];

  private constructor(
    /** A fixed id for saving the scale (in a cookie or the database). Never change it, or saved scales are lost. */
    readonly id: string,
    /** The scale name shown to people. It can change freely because nothing is saved by it. */
    readonly name: string,
    /** Semitone distances from the root, in order; intervals can extend beyond one octave. */
    readonly intervals: readonly number[],
  ) {}

  /** Finds a scale by its id, or returns undefined if the id is unknown. */
  static fromId(id: unknown): ScaleType | undefined {
    return ScaleType.ALL.find((scale) => scale.id === id);
  }
}
