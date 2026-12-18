/**
 * A face found in one camera frame (head mode, US-E7-02). This is the project's own type:
 * the face tracking adapter converts the library's result into it, so the core rules never depend on the library.
 */
export interface TrackedFace {
  /**
   * Where the head is and where it points, as a 4×4 matrix of 16 numbers in column-major order
   * (the first 4 numbers are the first column). It turns the face model into camera space,
   * where x points to the right of the camera image (not mirrored), y up, and z toward the camera.
   * The face model looks along +z, so a face looking straight at the camera has its third column near (0, 0, 1).
   */
  readonly poseMatrix: readonly number[];
  /** How open the mouth is, from 0 (closed) to 1 (wide open). In practice it rarely goes above about 0.6. */
  readonly jawOpen: number;
}
