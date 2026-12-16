import {
  DEFAULT_HEAD_CALIBRATION,
  headCalibrationForSensitivity,
  type HandControls,
  type HeadCalibration,
  type HeadFeatureExtractor,
} from '@instrument/domain';
import type { FaceTracker } from '../tracking/FaceTracker';

/**
 * Head mode (US-E7-02): reads the controls from the face instead of the hand.
 *   face tracker → head angles and mouth → calibration → the same controls the hand gives
 * The pointer follows the head's angles, not where the face is in the image, so the player
 * can stay in one place and only turn and tilt the head. The loop smooths the result like the hand's.
 */
export class HeadInput {
  constructor(
    private readonly tracker: FaceTracker,
    private readonly extractor: HeadFeatureExtractor,
    private calibration: HeadCalibration = DEFAULT_HEAD_CALIBRATION,
  ) {}

  /** A higher sensitivity needs a smaller turn of the head to reach the edges (from Low ±30° to High ±12°). */
  setSensitivity(sensitivity: number): void {
    this.calibration = headCalibrationForSensitivity(sensitivity);
  }

  /** The controls in the current frame, or null when no face is in view (the note then stops, as when the hand is lost). */
  read(video: HTMLVideoElement, nowMs: number): HandControls | null {
    const face = this.tracker.detect(video, nowMs);
    return face ? this.calibration.apply(this.extractor.extract(face)) : null;
  }
}
