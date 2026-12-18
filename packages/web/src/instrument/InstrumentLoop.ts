import {
  PointerSmoother,
  pickHand,
  type CalibrationProfile,
  type HandControls,
  type HandFeatureExtractor,
  type Handedness,
  type Instrument,
  type InstrumentFrame,
  cameraToView,
  type Point,
} from '@instrument/domain';
import type { HandTracker } from '../tracking/HandTracker';
import type { HeadInput } from './HeadInput';

/** Something that receives every instrument frame, like the sound output or the page. */
export type FrameListener = (frame: InstrumentFrame) => void;
export type FrameErrorListener = (error: unknown) => void;

/** The video has data for the current frame (HTMLMediaElement.HAVE_CURRENT_DATA). */
const HAVE_CURRENT_DATA = 2;

/**
 * The real-time loop: on every new camera frame it runs the pipeline
 *   tracker → dominant hand → features → calibration → instrument rules
 * and hands the resulting frame to every listener (sound, screen).
 * In head mode the first steps come from a HeadInput (face → angles and mouth → calibration) instead;
 * the smoothing, the instrument rules and the listeners stay the same.
 *
 * The loop doesn't know what the listeners do (Observer), so adding a new one,
 * like the game or a debug view, doesn't change this class.
 */
export class InstrumentLoop {
  private readonly listeners: FrameListener[] = [];
  private readonly errorListeners = new Set<FrameErrorListener>();
  private animationFrame: number | null = null;
  private lastVideoTime = -1;
  private readonly smoothing: PointerSmoother = new PointerSmoother();
  /** Set in head mode: the head plays instead of the hand. */
  private head: HeadInput | null = null;

  constructor(
    private readonly tracker: HandTracker,
    private readonly extractor: HandFeatureExtractor,
    private profile: CalibrationProfile,
    private readonly instrument: Instrument,
    private readonly video: HTMLVideoElement,
    private dominantHand: Handedness = 'Right',
  ) {}

  /** Changes which hand drives the instrument. Takes effect on the next processed frame. */
  setDominantHand(hand: Handedness): void {
    this.dominantHand = hand;
    this.smoothing.reset(); // reset smoothing, so the pointer doesn't jump
  }

  /** Plays with the head (US-E7-02), or with the hand again when given null. Takes effect on the next processed frame. */
  setHeadInput(head: HeadInput | null): void {
    this.head = head;
    this.smoothing.reset(); // the head and the hand point at different places, so don't ease from one to the other
  }

  /** Changes the calibration profile. Takes effect on the next processed frame. */
  setCalibrationProfile(profile: CalibrationProfile): void {
    this.profile = profile;
  }

  /** Changes the sensitivity. Takes effect on the next processed frame. */
  setSensitivity(sensitivity: number): void {
    this.smoothing.setSensitivity(sensitivity);
  }

  /** Adds a listener. Returns a function that removes it. */
  subscribe(listener: FrameListener): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    };
  }

  /** Adds a listener for errors that stop real-time processing. */
  subscribeError(listener: FrameErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  /** Starts processing camera frames. Calling it again while running does nothing. */
  start(): void {
    if (this.animationFrame !== null) return;
    const step = (now: number) => {
      try {
        this.tick(now);
      } catch (error) {
        this.animationFrame = null;
        for (const listener of this.errorListeners) listener(error);
        return;
      }
      this.animationFrame = requestAnimationFrame(step);
    };
    this.animationFrame = requestAnimationFrame(step);
  }

  /** Stops processing camera frames. */
  stop(): void {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  /** One step of the loop. Public so tests can run it without requestAnimationFrame. */
  tick(nowMs: number): void {
    // Screens refresh faster than cameras: only process a frame when the camera has a new one.
    if (this.video.readyState < HAVE_CURRENT_DATA || this.video.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastVideoTime = this.video.currentTime;

    const raw = this.head ? this.head.read(this.video, nowMs) : this.readHand(nowMs);
    if (!raw) this.smoothing.reset();
    const controls = raw ? { ...raw, pointer: this.smoothing.apply(raw.pointer) } : null;
    const frame = this.instrument.update(controls);
    for (const listener of this.listeners) {
      listener(frame);
    }
  }

  /** The dominant hand's controls in the current frame, before smoothing, or null when it is not in view. */
  private readHand(nowMs: number): HandControls | null {
    const hand = pickHand(this.tracker.detect(this.video, nowMs), this.dominantHand);
    if (!hand) return null;
    const features = this.extractor.extract(hand);
    return this.profile.apply({ ...features, pointer: this.toViewPoint(features.pointer) });
  }

  /** Moves the pointer from the camera image to what the player sees on the stage (the video is cropped by object-fit: cover). */
  private toViewPoint(point: Point): Point {
    const { videoWidth, videoHeight, clientWidth, clientHeight } = this.video;
    // Before the first frame, the sizes are 0 (or missing in a test), so leave the point as it is.
    if (!(videoWidth > 0 && videoHeight > 0 && clientWidth > 0 && clientHeight > 0)) return point;
    return cameraToView(
      point,
      { width: videoWidth, height: videoHeight },
      { width: clientWidth, height: clientHeight },
    );
  }
}
