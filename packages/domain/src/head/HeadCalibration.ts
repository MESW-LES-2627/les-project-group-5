import type { HandControls } from '../calibration/HandControls';
import { ControlCalibration } from '../calibration/ControlCalibration';
import { DEFAULT_SENSITIVITY } from '../calibration/CalibrationProfile';
import type { HeadFeatures } from './HeadFeatures';

/** Which way the head points: the two angles of HeadFeatures, in degrees. */
export type HeadPose = Pick<HeadFeatures, 'yaw' | 'pitch'>;

/** Looking straight at the camera. */
export const STRAIGHT_AHEAD: HeadPose = { yaw: 0, pitch: 0 };

/**
 * How head movements map onto the play area and the volume (head mode, US-E7-02).
 * The same idea as CalibrationProfile for the hand: one range per control, turned into 0–1.
 */
export class HeadCalibration {
  constructor(
    /** Range of the left/right angle (degrees) that covers the play area from left to right. */
    readonly yaw: ControlCalibration,
    /** Range of the up/down angle (degrees) that covers the play area from bottom to top. */
    readonly pitch: ControlCalibration,
    /** Range of the mouth opening, from closed (silent) to open (full volume). */
    readonly mouth: ControlCalibration,
  ) {}

  /**
   * Turns the head angles and the mouth into the same controls the hand gives.
   * The angles are measured from `neutral`, the player's resting head position, which puts the pointer
   * in the centre. The camera is rarely level with the face (a laptop webcam often looks up at it),
   * so measuring from the camera's axis would shift the whole play area.
   */
  apply(features: HeadFeatures, neutral: HeadPose = STRAIGHT_AHEAD): HandControls {
    return {
      pointer: {
        x: this.yaw.normalize(features.yaw - neutral.yaw),
        // Looking up moves the pointer up, and y 0 is the top of the play area.
        y: 1 - this.pitch.normalize(features.pitch - neutral.pitch),
      },
      volume: this.mouth.normalize(features.jawOpen),
    };
  }
}

/**
 * The mouth opening that gives silence and full volume. jawOpen rarely reaches 1,
 * so a comfortably open mouth (about 0.5) already plays at full volume.
 */
const MOUTH_CLOSED = 0.05;
const MOUTH_OPEN = 0.5;

/**
 * How far the head turns to reach the left or right edge of the play area, at Low, default and High.
 * A wider angle is steadier but needs a bigger movement.
 */
const YAW_LOW = 30;
const YAW_DEFAULT = 20;
const YAW_HIGH = 12;
/** The head tilts less easily up and down than it turns, so the up/down angle is 3/4 of the left/right one. */
const PITCH_PER_YAW = 0.75;

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** The angle, in degrees, that reaches the edge of the play area for a sensitivity from 0 (Low) to 1 (High). */
export function headYawRange(sensitivity: number): number {
  const s = Math.min(1, Math.max(0, sensitivity));
  return s < 0.5 ? lerp(YAW_LOW, YAW_DEFAULT, s * 2) : lerp(YAW_DEFAULT, YAW_HIGH, (s - 0.5) * 2);
}

/** The head calibration for a sensitivity from 0 (Low) to 1 (High). */
export function headCalibrationForSensitivity(sensitivity: number): HeadCalibration {
  const yaw = headYawRange(sensitivity);
  const pitch = yaw * PITCH_PER_YAW;
  return new HeadCalibration(
    new ControlCalibration(-yaw, yaw),
    new ControlCalibration(-pitch, pitch),
    new ControlCalibration(MOUTH_CLOSED, MOUTH_OPEN),
  );
}

/** The head calibration at the default sensitivity: about ±20° left/right and ±15° up/down. */
export const DEFAULT_HEAD_CALIBRATION = headCalibrationForSensitivity(DEFAULT_SENSITIVITY);
