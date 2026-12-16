import { describe, expect, it } from 'vitest';
import { HeadFeatureExtractor } from './HeadFeatureExtractor';
import { makeFace } from './testFaces';

const extractor = new HeadFeatureExtractor();

/** A head turned by `degrees` around the camera's up axis, written out by hand (column-major). */
function turnedAroundUpAxis(degrees: number): number[] {
  const angle = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 3, -2, -45, 1];
}

describe('HeadFeatureExtractor', () => {
  it('reads 0° for a face looking straight at the camera', () => {
    const features = extractor.extract(makeFace({ yaw: 0, pitch: 0 }));
    expect(features.yaw).toBeCloseTo(0);
    expect(features.pitch).toBeCloseTo(0);
  });

  it('mirrors the turn: nose toward the right of the camera image is toward the left of the screen', () => {
    // A positive turn around the up axis points the nose to the camera's right, which is the player's left.
    const features = extractor.extract({ poseMatrix: turnedAroundUpAxis(20), jawOpen: 0 });
    expect(features.yaw).toBeCloseTo(-20);
    expect(features.pitch).toBeCloseTo(0);
  });

  it.each([-30, -12, 12, 30])('reads a turn of %d°', (yaw) => {
    expect(extractor.extract(makeFace({ yaw })).yaw).toBeCloseTo(yaw);
  });

  it.each([-15, 9, 22])('reads a tilt of %d° (positive = up)', (pitch) => {
    expect(extractor.extract(makeFace({ pitch })).pitch).toBeCloseTo(pitch);
  });

  it('reads the tilt the same when the head is also turned', () => {
    const features = extractor.extract(makeFace({ yaw: 15, pitch: 10 }));
    expect(features.yaw).toBeCloseTo(15);
    expect(features.pitch).toBeCloseTo(10);
  });

  it('passes the mouth opening through', () => {
    expect(extractor.extract(makeFace({ jawOpen: 0.42 })).jawOpen).toBe(0.42);
  });

  it('rejects a pose matrix without 16 numbers', () => {
    expect(() => extractor.extract({ poseMatrix: [1, 0, 0], jawOpen: 0 })).toThrow(RangeError);
  });
});
