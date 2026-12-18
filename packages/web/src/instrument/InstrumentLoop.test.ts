import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CALIBRATION_PROFILE,
  HandFeatureExtractor,
  HeadFeatureExtractor,
  Instrument,
  type InstrumentFrame,
  type Layout,
} from '@instrument/domain';
import { makeFace, makeHand } from '@instrument/domain/testing';
import { FakeFaceTracker } from '../tracking/FakeFaceTracker';
import { FakeHandTracker } from '../tracking/FakeHandTracker';
import { HeadInput } from './HeadInput';
import { InstrumentLoop } from './InstrumentLoop';

/** A fake layout: left half of the play area is degree 1, right half is degree 2. */
const twoCells: Layout = { regions: () => [], hitTest: (point) => (point.x < 0.5 ? 1 : 2) };

/** Just enough of a video element for the loop: a ready state and a current time we can move forward. */
function fakeVideo() {
  return { readyState: 4, currentTime: 0 } as { readyState: number; currentTime: number } & HTMLVideoElement;
}

/** Moves the hand from x 0.7 to x 0.3 and returns how far the pointer moved. */
function pointerTravel(sensitivity: number): number {
  const { tracker, video, loop, frames } = setup();
  loop.setSensitivity(sensitivity);
  tracker.setHands([makeHand({ handedness: 'Right', indexTip: { x: 0.7, y: 0.5 }, reach: 2 })]);
  video.currentTime = 1;
  loop.tick(1000);
  tracker.setHands([makeHand({ handedness: 'Right', indexTip: { x: 0.3, y: 0.5 }, reach: 2 })]);
  video.currentTime = 2;
  loop.tick(1033);

  return Math.abs(frames[1].pointer!.x - frames[0].pointer!.x);
}

const bothHands = () => [
  makeHand({ handedness: 'Right', indexTip: { x: 0.75, y: 0.5 }, reach: 2 }), // degree 1
  makeHand({ handedness: 'Left', indexTip: { x: 0.25, y: 0.5 }, reach: 2 }), // degree 2
];

function setup() {
  const tracker = new FakeHandTracker();
  const video = fakeVideo();
  const loop = new InstrumentLoop(tracker, new HandFeatureExtractor(), DEFAULT_CALIBRATION_PROFILE, new Instrument(twoCells), video, 'Right');
  const frames: InstrumentFrame[] = [];
  loop.subscribe((frame) => frames.push(frame));
  return { tracker, video, loop, frames };
}

describe('InstrumentLoop', () => {
  it('runs the pipeline and sends the frame to listeners', () => {
    const { tracker, video, loop, frames } = setup();
    // Camera sees the fingertip on its right (x 0.75); mirrored, that's the player's left → degree 1.
    tracker.setHands([makeHand({ handedness: 'Right', indexTip: { x: 0.75, y: 0.5 }, reach: 2 })]);
    video.currentTime = 1;
    loop.tick(1000);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ handDetected: true, degree: 1, volume: 1, sounding: true });
    expect(frames[0].change).toEqual({ kind: 'start', degree: 1 });
  });

  it('skips the step when the camera has no new frame', () => {
    const { tracker, video, loop, frames } = setup();
    tracker.setHands([makeHand({})]);
    video.currentTime = 1;
    loop.tick(1000);
    loop.tick(1016);
    expect(frames).toHaveLength(1);
  });

  it('skips the step while the video is not ready', () => {
    const { video, loop, frames } = setup();
    video.readyState = 1;
    video.currentTime = 1;
    loop.tick(1000);
    expect(frames).toHaveLength(0);
  });

  it.each([
    ['Right', 'Left'],
    ['Left', 'Right'],
  ] as const)('reports no hand when %s is chosen and only %s is in view', (chosen, visible) => {
    const { tracker, video, loop, frames } = setup();
    loop.setDominantHand(chosen);
    tracker.setHands([makeHand({ handedness: visible, indexTip: { x: 0.75, y: 0.5 }, reach: 2 })]);
    video.currentTime = 1;
    loop.tick(1000);
    expect(frames[0]).toMatchObject({ handDetected: false, sounding: false, degree: null });
  });

  it('stops sending frames to a listener after it unsubscribes', () => {
    const { tracker, video, loop } = setup();
    const received: InstrumentFrame[] = [];
    const unsubscribe = loop.subscribe((frame) => received.push(frame));
    tracker.setHands([makeHand({})]);
    video.currentTime = 1;
    loop.tick(1000);
    unsubscribe();
    video.currentTime = 2;
    loop.tick(1033);
    expect(received).toHaveLength(1);
  });

  it('follows the hand chosen with setDominantHand and ignores the other', () => {
    const { tracker, video, loop, frames } = setup();
    tracker.setHands(bothHands());

    video.currentTime = 1;
    loop.tick(1000);
    expect(frames[0]).toMatchObject({ handDetected: true, degree: 1 });

    loop.setDominantHand('Left');
    video.currentTime = 2;
    loop.tick(1033);
    expect(frames[1]).toMatchObject({ handDetected: true, degree: 2 });
  });

  it('reports a frame-processing error and stops the animation loop', () => {
    const { tracker, video, loop } = setup();
    const onError = vi.fn();
    let nextFrame: FrameRequestCallback | undefined;
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      nextFrame = callback;
      return 1;
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    tracker.detect = () => {
      throw new Error('tracking failed');
    };
    video.currentTime = 1;
    loop.subscribeError(onError);

    try {
      loop.start();
      nextFrame?.(1000);
      expect(onError).toHaveBeenCalledOnce();
      expect(onError.mock.calls[0][0]).toMatchObject({ message: 'tracking failed' });
      expect(requestFrame).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('smooths the pointer more at Low than at High', () => {
    expect(pointerTravel(0)).toBeLessThan(pointerTravel(1));
  });

  it('ignores tiny movements at Low (dead zone)', () => {
    const { tracker, video, loop, frames } = setup();
    loop.setSensitivity(0);
    tracker.setHands([makeHand({ handedness: 'Right', indexTip: { x: 0.7, y: 0.5 }, reach: 2 })]);
    video.currentTime = 1;
    loop.tick(1000);
    tracker.setHands([makeHand({ handedness: 'Right', indexTip: { x: 0.701, y: 0.5 }, reach: 2 })]);
    video.currentTime = 2;
    loop.tick(1033);
    expect(frames[1].pointer).toEqual(frames[0].pointer);
  });
});

describe('InstrumentLoop in head mode', () => {
  /**
   * The hand setup with a head input plugged in, and a helper that shows one face per camera frame.
   * The player first rests their head at `resting` (straight at the camera unless given), then the face is lost
   * for one frame, so the pointer smoothing starts fresh. Those two frames are not kept.
   */
  function setupHead(resting = makeFace()) {
    const hand = setup();
    const faces = new FakeFaceTracker();
    const head = new HeadInput(faces, new HeadFeatureExtractor());
    hand.loop.setHeadInput(head);
    let time = 0;
    const show = (face: ReturnType<typeof makeFace> | null) => {
      faces.setFace(face);
      time += 1;
      hand.video.currentTime = time;
      hand.loop.tick(time * 33);
    };
    show(resting);
    show(null);
    hand.frames.length = 0;
    return { ...hand, head, show };
  }

  it('moves the pointer to the side the head turns', () => {
    const { frames, show } = setupHead();
    show(makeFace({ yaw: -15, jawOpen: 0.5 }));
    expect(frames[0]).toMatchObject({ handDetected: true, degree: 1, sounding: true });
    expect(frames[0].pointer!.x).toBeLessThan(0.5);

    const other = setupHead();
    other.show(makeFace({ yaw: 15, jawOpen: 0.5 }));
    expect(other.frames[0]).toMatchObject({ degree: 2 });
  });

  it('moves the pointer up when the head tilts up', () => {
    const { frames, show } = setupHead();
    show(makeFace({ pitch: 10 }));
    expect(frames[0].pointer!.y).toBeLessThan(0.5);
  });

  it('is silent with the mouth closed and plays louder the wider it opens', () => {
    const { frames, show } = setupHead();
    show(makeFace({ yaw: -15, jawOpen: 0.02 }));
    show(makeFace({ yaw: -15, jawOpen: 0.2 }));
    show(makeFace({ yaw: -15, jawOpen: 0.4 }));
    expect(frames[0]).toMatchObject({ sounding: false, volume: 0 });
    expect(frames[1]).toMatchObject({ sounding: true });
    expect(frames[2].volume).toBeGreaterThan(frames[1].volume);
  });

  it('stops the note when the face leaves the camera view', () => {
    const { frames, show } = setupHead();
    show(makeFace({ yaw: -15, jawOpen: 0.5 }));
    show(null);
    expect(frames[1]).toMatchObject({ handDetected: false, sounding: false, pointer: null });
    expect(frames[1].change).toEqual({ kind: 'stop' });
  });

  it('keeps the pointer still when the head only shakes a little', () => {
    const { frames, show } = setupHead();
    show(makeFace({ yaw: 5, pitch: 3 }));
    show(makeFace({ yaw: 5.2, pitch: 2.8 }));
    expect(frames[1].pointer).toEqual(frames[0].pointer);
  });

  it('measures the head from its resting position, so a tilted camera still centres the pointer', () => {
    // The camera looks up at the player: their level head is seen 18° down.
    const { frames, show } = setupHead(makeFace({ pitch: -18 }));
    show(makeFace({ pitch: -18 }));
    show(makeFace({ pitch: -18 + 15 }));
    expect(frames[0].pointer!.y).toBeCloseTo(0.5);
    expect(frames[1].pointer!.y).toBeLessThan(0.3);
  });

  it('keeps the resting position when the face is lost for a moment, and takes a new one after recentre', () => {
    const { head, frames, show } = setupHead();
    show(null);
    show(makeFace({ yaw: 15 }));
    expect(frames[1].pointer!.x).toBeGreaterThan(0.8);

    head.recentre();
    show(null); // start the smoothing fresh, as when the player presses Start
    show(makeFace({ yaw: 15 }));
    expect(frames[3].pointer!.x).toBeCloseTo(0.5);
  });

  it('ignores the hand in head mode, and plays with the hand again when head mode is turned off', () => {
    const { tracker, loop, frames, show } = setupHead();
    tracker.setHands([makeHand({ handedness: 'Right', indexTip: { x: 0.75, y: 0.5 }, reach: 2 })]);
    show(null);
    expect(frames[0]).toMatchObject({ handDetected: false });

    loop.setHeadInput(null);
    show(null);
    expect(frames[1]).toMatchObject({ handDetected: true, degree: 1 });
  });
});
