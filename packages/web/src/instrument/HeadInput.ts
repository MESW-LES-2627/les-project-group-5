import {
  DEFAULT_HEAD_CALIBRATION,
  headCalibrationForSensitivity,
  type HandControls,
  type HeadCalibration,
  type HeadFeatureExtractor,
  type HeadPose,
} from '@instrument/domain';
import type { FaceTracker } from '../tracking/FaceTracker';

/**
 * Head mode (US-E7-02): reads the controls from the face instead of the hand.
 *   face tracker → head angles and mouth → calibration → the same controls the hand gives
 * The pointer follows the head's angles, not where the face is in the image, so the player
 * can stay in one place and only turn and tilt the head. The loop smooths the result like the hand's.
 *
 * The angles are measured from the player's resting head position: the first one seen after recentre()
 * puts the pointer in the centre, wherever the camera is.
 */
export class HeadInput {
  /** The resting head position, or null until the first face after recentre(). */
  private neutral: HeadPose | null = null;

  constructor(
    private readonly tracker: FaceTracker,
    private readonly extractor: HeadFeatureExtractor,
    private calibration: HeadCalibration = DEFAULT_HEAD_CALIBRATION,
  ) {}

  /** A higher sensitivity needs a smaller turn of the head to reach the edges (from Low ±30° to High ±12°). */
  setSensitivity(sensitivity: number): void {
    this.calibration = headCalibrationForSensitivity(sensitivity);
  }

  /**
   * Takes the next face seen as the resting head position. Call it when the player starts playing with the head:
   * they are then looking at the screen. It is not taken again when the face is lost for a moment,
   * because the head might come back turned.
   */
  recentre(): void {
    this.neutral = null;
  }

  /** The controls in the current frame, or null when no face is in view (the note then stops, as when the hand is lost). */
  read(video: HTMLVideoElement, nowMs: number): HandControls | null {
    const face = this.tracker.detect(video, nowMs);
    if (!face) return null;
    const features = this.extractor.extract(face);
    this.neutral ??= { yaw: features.yaw, pitch: features.pitch };
    return this.calibration.apply(features, this.neutral);
  }
}
