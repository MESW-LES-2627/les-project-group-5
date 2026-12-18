import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { TrackedFace } from '@instrument/domain';
import type { FaceTracker } from './FaceTracker';

// Files served by Vite from packages/web/public/ (see README: the WASM folder is copied on npm install).
const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const MODEL_PATH = `${import.meta.env.BASE_URL}models/face_landmarker.task`;

/** The blendshape that scores how open the mouth is (0 closed, 1 wide open). */
const JAW_OPEN = 'jawOpen';

/**
 * FaceTracker implemented with MediaPipe's FaceLandmarker.
 * Only this file and MediaPipeHandTracker may import MediaPipe (enforced by ESLint).
 *
 * It translates MediaPipe's result into the project's own TrackedFace type: the head's pose matrix
 * and the jawOpen score. Nothing else depends on MediaPipe.
 */
export class MediaPipeFaceTracker implements FaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private loading: Promise<void> | null = null;
  private lastTimestampMs = -1;
  private useCpuOnly = false;

  /** Safe to call several times: the model is loaded once. If loading fails, the next call tries again. */
  init(): Promise<void> {
    if (!this.loading) {
      this.loading = this.load().catch((error: unknown) => {
        this.loading = null;
        throw error;
      });
    }
    return this.loading;
  }

  private async load(): Promise<void> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    if (this.useCpuOnly) {
      this.landmarker = await this.create(fileset, 'CPU');
      return;
    }
    try {
      this.landmarker = await this.create(fileset, 'GPU');
    } catch {
      // Some machines or browsers can't use the GPU delegate. The CPU is slower but works everywhere.
      this.landmarker = await this.create(fileset, 'CPU');
    }
  }

  detect(video: HTMLVideoElement, timestampMs: number): TrackedFace | null {
    if (!this.landmarker) {
      throw new Error('MediaPipeFaceTracker.detect() called before init()');
    }
    // In video mode, MediaPipe requires strictly increasing timestamps.
    const timestamp = Math.max(timestampMs, this.lastTimestampMs + 1);
    this.lastTimestampMs = timestamp;
    return toTrackedFace(this.landmarker.detectForVideo(video, timestamp));
  }

  /** Releases a failed tracker so the next init can retry with the more compatible CPU delegate. */
  resetForRetry(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.loading = null;
    this.lastTimestampMs = -1;
    this.useCpuOnly = true;
  }

  private create(fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, delegate: 'GPU' | 'CPU') {
    return FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate },
      runningMode: 'VIDEO',
      // One player plays at a time; other faces in the background are ignored.
      numFaces: 1,
      // The mouth (jawOpen) sets the volume, and the pose matrix gives the head's angles.
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
  }
}

/** The first face, or null when there is no face or MediaPipe left out the pose or the mouth score. */
function toTrackedFace(result: FaceLandmarkerResult): TrackedFace | null {
  // MediaPipe gives the matrix as a flat list in column-major order, the order TrackedFace expects.
  const matrix = result.facialTransformationMatrixes?.[0];
  const jawOpen = result.faceBlendshapes?.[0]?.categories.find((category) => category.categoryName === JAW_OPEN);
  if (!matrix || !jawOpen) return null;
  return { poseMatrix: [...matrix.data], jawOpen: jawOpen.score };
}
