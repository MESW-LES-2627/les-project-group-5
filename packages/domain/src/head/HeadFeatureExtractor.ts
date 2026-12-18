import type { HeadFeatures } from './HeadFeatures';
import type { TrackedFace } from './TrackedFace';

const MATRIX_SIZE = 16;
const DEGREES_PER_RADIAN = 180 / Math.PI;

/**
 * Turns a tracked face into the head angles and the mouth opening.
 *
 * The angles come from the direction the face points (the third column of the pose matrix),
 * so they don't change when the player moves closer to the camera or sideways in the image.
 * The left/right angle is mirrored, because the player sees the camera image as a mirror:
 * turning the head to the player's left must move the pointer to the left of the screen.
 */
export class HeadFeatureExtractor {
  /** Reads the angles and the mouth opening. Throws a RangeError if the pose matrix doesn't have 16 numbers. */
  extract(face: TrackedFace): HeadFeatures {
    if (face.poseMatrix.length !== MATRIX_SIZE) {
      throw new RangeError(`Expected a pose matrix of ${MATRIX_SIZE} numbers, got ${face.poseMatrix.length}`);
    }
    // Where the nose points, in camera space (x = right of the camera image, y = up, z = toward the camera).
    const [x, y, z] = face.poseMatrix.slice(8, 11);
    return {
      // Minus: the camera's right is the left of the mirrored screen.
      yaw: Math.atan2(-x, z) * DEGREES_PER_RADIAN,
      pitch: Math.atan2(y, Math.hypot(x, z)) * DEGREES_PER_RADIAN,
      jawOpen: face.jawOpen,
    };
  }
}
