import type { Degree, Scale } from '@instrument/domain';
import type { Synth } from '../audio/Synth';

const NOTE_DURATION_MS = 500;
const NOTE_GAP_MS = 150;
const PLAYBACK_VOLUME = 0.6;

/** Plays an exercise one note at a time and reports which note should be highlighted. */
export class MelodyPlayback {
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private active = false;

  constructor(private readonly synth: Synth) {}

  async play(
    scale: Scale,
    sequence: readonly Degree[],
    onNote: (index: number | null) => void,
    onComplete: () => void,
    onError: (error: unknown) => void,
  ): Promise<void> {
    this.cancel();
    const generation = this.generation;

    try {
      await this.synth.start();
      if (generation !== this.generation) return;
      this.active = true;
      this.synth.setVolume(PLAYBACK_VOLUME);
      this.playNote(0, generation, scale, sequence, onNote, onComplete, onError);
    } catch (error) {
      if (generation === this.generation) {
        this.stopAudio();
        onNote(null);
        onError(error);
      }
    }
  }

  cancel(): void {
    this.generation += 1;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.stopAudio();
  }

  private playNote(
    index: number,
    generation: number,
    scale: Scale,
    sequence: readonly Degree[],
    onNote: (index: number | null) => void,
    onComplete: () => void,
    onError: (error: unknown) => void,
  ): void {
    if (generation !== this.generation) return;
    const degree = sequence[index];
    if (degree === undefined) {
      this.finish(onNote, onComplete);
      return;
    }

    try {
      onNote(index);
      this.synth.noteOn(scale.frequencyOf(degree));
      this.timer = setTimeout(() => {
        this.timer = null;
        if (generation !== this.generation) return;

        if (index + 1 === sequence.length) {
          this.finish(onNote, onComplete);
        } else {
          this.synth.noteOff();
          this.timer = setTimeout(() => {
            this.timer = null;
            this.playNote(index + 1, generation, scale, sequence, onNote, onComplete, onError);
          }, NOTE_GAP_MS);
        }
      }, NOTE_DURATION_MS);
    } catch (error) {
      this.stopAudio();
      onNote(null);
      onError(error);
    }
  }

  private finish(onNote: (index: number | null) => void, onComplete: () => void): void {
    this.stopAudio();
    onNote(null);
    onComplete();
  }

  private stopAudio(): void {
    if (!this.active) return;
    this.active = false;
    this.synth.noteOff();
    this.synth.setVolume(0);
  }
}
