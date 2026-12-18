import type { TrackedFace } from '@instrument/domain';

/**
 * Finds the player's face in camera frames (head mode, US-E7-02).
 * Only the adapter that implements this interface may import the tracking library (MediaPipe).
 * Tests use a fake implementation, so no camera is needed.
 */
export interface FaceTracker {
  /** Loads the model. Call once before detect(). */
  init(): Promise<void>;

  /** The face found in the current video frame, or null if there is none. */
  detect(video: HTMLVideoElement, timestampMs: number): TrackedFace | null;
}
