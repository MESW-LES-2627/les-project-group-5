import type { TrackedFace } from '@instrument/domain';
import type { FaceTracker } from './FaceTracker';

/**
 * A FaceTracker for tests without a camera: it returns whatever face it was given.
 * Change it with setFace() between calls to simulate movement.
 */
export class FakeFaceTracker implements FaceTracker {
  private face: TrackedFace | null = null;

  async init(): Promise<void> {}

  /** Sets the face that the next detect() calls will return (null = no face in view). */
  setFace(face: TrackedFace | null): void {
    this.face = face;
  }

  detect(_video: HTMLVideoElement, _timestampMs: number): TrackedFace | null {
    return this.face;
  }
}
