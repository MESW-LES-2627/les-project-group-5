import { describe, expect, it } from 'vitest';
import { DEFAULT_HEAD_CALIBRATION, headCalibrationForSensitivity, headYawRange } from './HeadCalibration';

const head = (yaw: number, pitch: number, jawOpen = 0.3) => ({ yaw, pitch, jawOpen });

describe('DEFAULT_HEAD_CALIBRATION', () => {
  const calibration = DEFAULT_HEAD_CALIBRATION;

  it('puts the pointer in the centre when looking straight at the camera', () => {
    expect(calibration.apply(head(0, 0)).pointer).toEqual({ x: 0.5, y: 0.5 });
  });

  it('moves the pointer in the direction the head turns', () => {
    expect(calibration.apply(head(-10, 0)).pointer.x).toBeLessThan(0.5);
    expect(calibration.apply(head(10, 0)).pointer.x).toBeGreaterThan(0.5);
  });

  it('moves the pointer up when looking up and down when looking down', () => {
    expect(calibration.apply(head(0, 8)).pointer.y).toBeLessThan(0.5);
    expect(calibration.apply(head(0, -8)).pointer.y).toBeGreaterThan(0.5);
  });

  it('reaches the left and right edges at about 20°', () => {
    expect(calibration.apply(head(-20, 0)).pointer.x).toBeCloseTo(0);
    expect(calibration.apply(head(20, 0)).pointer.x).toBeCloseTo(1);
  });

  it('reaches the top and bottom edges at about 15°', () => {
    expect(calibration.apply(head(0, 15)).pointer.y).toBeCloseTo(0);
    expect(calibration.apply(head(0, -15)).pointer.y).toBeCloseTo(1);
  });

  it('keeps the pointer on the play area when the head turns further', () => {
    expect(calibration.apply(head(-45, 40)).pointer).toEqual({ x: 0, y: 0 });
    expect(calibration.apply(head(45, -40)).pointer).toEqual({ x: 1, y: 1 });
  });

  describe('measured from the player\'s resting head position', () => {
    // A laptop webcam tilted up: the player looks level at the screen, which the camera sees as 18° down.
    const resting = { yaw: 4, pitch: -18 };

    it('puts the pointer in the centre at the resting position', () => {
      expect(calibration.apply(head(4, -18), resting).pointer).toEqual({ x: 0.5, y: 0.5 });
    });

    it('reaches every edge with the same turn and tilt as from straight ahead', () => {
      expect(calibration.apply(head(4 - 20, -18), resting).pointer.x).toBeCloseTo(0);
      expect(calibration.apply(head(4 + 20, -18), resting).pointer.x).toBeCloseTo(1);
      expect(calibration.apply(head(4, -18 + 15), resting).pointer.y).toBeCloseTo(0);
      expect(calibration.apply(head(4, -18 - 15), resting).pointer.y).toBeCloseTo(1);
    });
  });

  describe('volume', () => {
    it('is silent with the mouth closed', () => {
      expect(calibration.apply(head(0, 0, 0)).volume).toBe(0);
      expect(calibration.apply(head(0, 0, 0.05)).volume).toBe(0);
    });

    it('gets louder the wider the mouth opens', () => {
      const little = calibration.apply(head(0, 0, 0.15)).volume;
      const more = calibration.apply(head(0, 0, 0.35)).volume;
      expect(little).toBeGreaterThan(0);
      expect(more).toBeGreaterThan(little);
    });

    it('is full with a comfortably open mouth (0.5), without having to reach 1', () => {
      expect(calibration.apply(head(0, 0, 0.5)).volume).toBe(1);
      expect(calibration.apply(head(0, 0, 0.8)).volume).toBe(1);
    });
  });
});

describe('headCalibrationForSensitivity', () => {
  it.each([
    [0, 30],
    [0.5, 20],
    [1, 12],
  ])('at sensitivity %d the edge is at ±%d°', (sensitivity, degrees) => {
    expect(headYawRange(sensitivity)).toBeCloseTo(degrees);
    const calibration = headCalibrationForSensitivity(sensitivity);
    expect(calibration.apply(head(degrees, 0)).pointer.x).toBeCloseTo(1);
    expect(calibration.apply(head(-degrees, 0)).pointer.x).toBeCloseTo(0);
  });

  it('needs a smaller tilt than turn to reach the edge', () => {
    const calibration = headCalibrationForSensitivity(0.5);
    expect(calibration.pitch.max).toBeCloseTo(15);
  });

  it('needs less movement the higher the sensitivity', () => {
    const low = headCalibrationForSensitivity(0).apply(head(10, 0)).pointer.x;
    const high = headCalibrationForSensitivity(1).apply(head(10, 0)).pointer.x;
    expect(high).toBeGreaterThan(low);
  });

  it('clamps a sensitivity outside 0..1', () => {
    expect(headYawRange(-1)).toBe(headYawRange(0));
    expect(headYawRange(2)).toBe(headYawRange(1));
  });
});
