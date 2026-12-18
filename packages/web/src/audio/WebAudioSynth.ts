import { SoundPreset } from '@instrument/domain';
import type { Synth } from './Synth';

/** How quickly volume follows movement; smoothing prevents abrupt level changes. */
const VOLUME_SMOOTHING_SECONDS = 0.03;
/**
 * setTargetAtTime moves a value quickly at first and then slowly, like a real instrument fading out.
 * It gets 99% of the way in about 5 time constants, so the decay ends close to decaySeconds.
 */
const DECAY_TIME_CONSTANTS = 5;
/** The filter darkens a bit more slowly than the volume falls, so the note doesn't sound muffled too early. */
const FILTER_TIME_CONSTANTS = 3;

/** The browser audio components created for each individual note. */
interface Voice {
  /** Generates the tone at the requested frequency. */
  readonly oscillator: OscillatorNode;
  /** Controls the note's fade in and fade out. */
  readonly envelope: GainNode;
  /** Removes high frequencies; each note has its own, so a struck note can get darker as it fades. */
  readonly filter: BiquadFilterNode;
  /** How long this note fades out when it stops (from its preset). */
  readonly releaseSeconds: number;
}

/**
 * Creates and controls sound using the browser's Web Audio API.
 * The only file in the project allowed to use the Web Audio API (enforced by ESLint).
 *
 * Sound path: tone generator → note fade → tone filter → overall volume → speakers.
 * Each note gets its own tone generator, fade control and filter, set from the chosen SoundPreset.
 * The overall volume is shared, and it follows the hand.
 */
export class WebAudioSynth implements Synth {
  // These are created when playback starts; null means audio is not ready yet.
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  // There can be only one active note at a time.
  private voice: Voice | null = null;
  private preset: SoundPreset = SoundPreset.SOFT;

  /** Create the shared audio components once, then enable the browser's audio context. */
  async start(): Promise<void> {
    if (!this.context) {
      // The context is the browser's audio workspace; audio nodes are created inside it.
      const context = new AudioContext();
      const master = context.createGain();
      // Start silent until a note and its volume are set.
      master.gain.value = 0;
      master.connect(context.destination);

      // Save these shared components so later notes can reuse them.
      this.context = context;
      this.master = master;
    }
    // Browsers keep audio suspended until a user action (like clicking Start) resumes it.
    await this.context.resume();
  }

  /** The next note uses this sound. A note already playing keeps its own until it stops. */
  setPreset(preset: SoundPreset): void {
    this.preset = preset;
  }

  /** Start a tone at the requested frequency, replacing any note already playing. */
  noteOn(frequencyHz: number): void {
    const { context, master } = this.ready();
    // Fade out the previous tone before replacing it.
    this.releaseVoice();

    const preset = this.preset;
    const now = context.currentTime;
    const decayStart = now + preset.attackSeconds;

    // An oscillator generates a repeating sound wave; its frequency sets the pitch and its shape the timbre.
    const oscillator = context.createOscillator();
    oscillator.type = preset.waveform;
    oscillator.frequency.value = frequencyHz;

    // The filter starts bright and, for struck sounds, gets darker during the decay.
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(preset.filterStartHz, now);
    if (preset.decaySeconds > 0 && preset.filterEndHz !== preset.filterStartHz) {
      filter.frequency.setTargetAtTime(preset.filterEndHz, decayStart, preset.decaySeconds / FILTER_TIME_CONSTANTS);
    }

    // The envelope: rise to the preset's gain (attack), then fall to the sustain level (decay) and stay there.
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(preset.gain, decayStart);
    if (preset.sustainLevel < 1) {
      // A target of 0 is fine here: setTargetAtTime gets closer and closer to it without an error.
      const sustain = preset.gain * preset.sustainLevel;
      envelope.gain.setTargetAtTime(sustain, decayStart, preset.decaySeconds / DECAY_TIME_CONSTANTS);
    }

    // Send this note through its fade control and its filter to the overall volume.
    oscillator.connect(envelope).connect(filter).connect(master);
    oscillator.start(now);
    this.voice = { oscillator, envelope, filter, releaseSeconds: preset.releaseSeconds };
  }

  /** Fade out and stop whichever note is currently playing. */
  noteOff(): void {
    this.ready();
    this.releaseVoice();
  }

  /** Set the shared output volume, limiting values to the supported 0-to-1 range. */
  setVolume(volume: number): void {
    const { context, master } = this.ready();
    const clamped = Math.min(1, Math.max(0, volume));
    master.gain.setTargetAtTime(clamped, context.currentTime, VOLUME_SMOOTHING_SECONDS);
  }

  /** Fade out the active note, stop its tone generator, and release its audio resources. */
  private releaseVoice(): void {
    if (!this.voice || !this.context) {
      return;
    }
    const { oscillator, envelope, filter, releaseSeconds } = this.voice;
    const now = this.context.currentTime;
    // Replace any pending fade instructions (attack or decay) with a short fade to silence from where it is now.
    envelope.gain.cancelScheduledValues(now);
    envelope.gain.setValueAtTime(envelope.gain.value, now);
    envelope.gain.linearRampToValueAtTime(0, now + releaseSeconds);
    oscillator.stop(now + releaseSeconds);
    // Disconnect the per-note audio components after the fade has finished.
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      filter.disconnect();
    };
    this.voice = null;
  }

  /** Return the shared audio components, or report that start() was not called yet. */
  private ready(): { context: AudioContext; master: GainNode } {
    if (!this.context || !this.master) {
      throw new Error('WebAudioSynth used before start()');
    }
    return { context: this.context, master: this.master };
  }
}
