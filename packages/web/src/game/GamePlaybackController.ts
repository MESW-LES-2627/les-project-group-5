import { DEGREES, type Degree, type Instrument } from '@instrument/domain';
import type { SoundOutput } from '../audio/SoundOutput';
import type { Synth } from '../audio/Synth';
import type { InstrumentLoop } from '../instrument/InstrumentLoop';
import type { GamePage } from '../pages/GamePage';
import type { InstrumentPage } from '../pages/InstrumentPage';
import { MelodyPlayback } from './MelodyPlayback';

/** Connects the Game button to timed audio playback and the shared instrument display. */
export class GamePlaybackController {
  private readonly melody: MelodyPlayback;

  constructor(
    synth: Synth,
    private readonly gamePage: GamePage,
    private readonly instrumentPage: InstrumentPage,
    private readonly instrument: Instrument,
    private readonly loop: InstrumentLoop,
    private readonly sound: SoundOutput,
    private readonly isInstrumentStarted: () => boolean,
    private readonly isInstrumentVisible: () => boolean,
  ) {
    this.melody = new MelodyPlayback(synth);
    gamePage.onPlay(() => this.play());
  }

  cancel(): void {
    this.melody.cancel();
    this.gamePage.setPlaybackState('ready');
    this.instrumentPage.highlightDegree(null);
    this.instrument.update(null);
  }

  stopCurrentNote(): void {
    this.sound.stop();
    this.instrument.update(null);
    this.instrumentPage.highlightDegree(null);
  }

  syncRoute(instrumentVisible: boolean, gameVisible: boolean): void {
    if (this.gamePage.isPlayingMelody && !gameVisible) this.cancel();
    if (!this.isInstrumentStarted()) return;

    const gameModeChanged = this.gamePage.isVisible !== gameVisible;
    if (!instrumentVisible) this.loop.stop();
    if (!instrumentVisible || gameModeChanged) {
      this.instrument.update(null);
      this.sound.stop();
    }
    if (instrumentVisible) this.loop.start();
  }

  private play(): void {
    const scale = this.gamePage.scale;
    const sequence = this.gamePage.sequence;
    if (!scale || !sequence) return;

    const degrees: Degree[] = [];
    for (const note of sequence) {
      const degree = DEGREES.find((candidate) => scale.noteNameOf(candidate) === note);
      if (degree === undefined) {
        this.gamePage.showPlaybackError('An exercise note is not available in its scale.');
        return;
      }
      degrees.push(degree);
    }

    if (this.isInstrumentStarted()) {
      this.loop.stop();
      this.instrument.update(null);
      this.sound.stop();
    }
    this.gamePage.showProgressMessage('');
    this.gamePage.setPlaybackState('playing');
    void this.melody.play(
      scale,
      degrees,
      (index) => {
        const degree = index === null ? null : (degrees[index] ?? null);
        this.instrumentPage.highlightDegree(degree);
      },
      () => {
        this.gamePage.setPlaybackState('responding');
        this.resumeInstrument();
      },
      (error: unknown) => {
        console.error('Could not play the exercise melody.', error);
        this.gamePage.showPlaybackError(error instanceof Error ? error.message : String(error));
        this.resumeInstrument();
      },
    );
  }

  private resumeInstrument(): void {
    if (this.isInstrumentStarted() && this.isInstrumentVisible()) this.loop.start();
  }
}
