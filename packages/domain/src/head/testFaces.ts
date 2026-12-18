import type { TrackedFace } from './TrackedFace';

const RADIANS_PER_DEGREE = Math.PI / 180;

/** What a test face should look like, in the player's (mirrored) view. */
export interface FaceOptions {
  /** Degrees, positive = head turned toward the right of the screen. */
  yaw?: number;
  /** Degrees, positive = looking up. */
  pitch?: number;
  jawOpen?: number;
}

/**
 * Builds a face for tests, with a real rotation matrix (turn, then tilt) 50 cm in front of the camera.
 * Turning toward the right of the mirrored screen is turning toward the left of the camera image,
 * so it is a negative rotation around the camera's up axis.
 */
export function makeFace({ yaw = 0, pitch = 0, jawOpen = 0.3 }: FaceOptions = {}): TrackedFace {
  const turn = -yaw * RADIANS_PER_DEGREE;
  const tilt = -pitch * RADIANS_PER_DEGREE;
  const [ct, st, cl, sl] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
  // Column-major: each line below is one column of rotation(up axis, turn) × rotation(right axis, tilt).
  const poseMatrix = [
    ct, 0, -st, 0,
    st * sl, cl, ct * sl, 0,
    st * cl, -sl, ct * cl, 0,
    0, 0, -50, 1,
  ];
  return { poseMatrix, jawOpen };
}
