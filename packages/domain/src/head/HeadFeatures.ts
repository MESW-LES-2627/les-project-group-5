/** What the instrument reads from the head in one frame, before calibration. */
export interface HeadFeatures {
  /**
   * How far the head is turned, in degrees, in the player's (mirrored) view:
   * 0 = looking at the camera, positive = toward the right of the screen, negative = toward the left.
   */
  readonly yaw: number;
  /** How far the head is tilted, in degrees: 0 = level, positive = looking up, negative = looking down. */
  readonly pitch: number;
  /** How open the mouth is, from 0 (closed) to 1 (wide open). */
  readonly jawOpen: number;
}
