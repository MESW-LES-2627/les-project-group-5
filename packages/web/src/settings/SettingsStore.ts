import {
  DEFAULT_PLAYER_SETTINGS,
  fromSaved,
  toSaved,
  type Handedness,
  type LayoutKind,
  type PitchClass,
  type PlayerSettings,
  type PlayMode,
  type ScaleType,
  type SoundPreset,
} from '@instrument/domain';
import type { SettingsStorage } from './SettingsStorage';
import { CookieSettingsStorage } from './CookieSettingsStorage';

const DEFAULT_PLAY_WITH = DEFAULT_PLAYER_SETTINGS.playWith;
const DEFAULT_HAND = DEFAULT_PLAYER_SETTINGS.hand;
const DEFAULT_CAMERA_PREVIEW = DEFAULT_PLAYER_SETTINGS.cameraPreview;
const DEFAULT_PITCH = DEFAULT_PLAYER_SETTINGS.pitch;
const DEFAULT_SCALE = DEFAULT_PLAYER_SETTINGS.scale;
const DEFAULT_LAYOUT = DEFAULT_PLAYER_SETTINGS.layout;
const DEFAULT_SENSITIVITY = DEFAULT_PLAYER_SETTINGS.sensitivity;
const DEFAULT_SOUND = DEFAULT_PLAYER_SETTINGS.sound;

type HandListener = (hand: Handedness) => void;
type CameraPreviewListener = (visible: boolean) => void;
type SoundListener = (sound: SoundPreset) => void;

/**
 * Turns the saved text into a value, or null if it isn't JSON. The text comes from a cookie the user can edit;
 * fromSaved() (domain) then forgives any missing or invalid setting.
 */
const parseSaved = (raw: string | null): unknown => {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/** Holds the player's settings. Pages report changes to it; the loop and the instrument page listen to it. */
export class SettingsStore {
  private currentPlayWith: PlayMode = DEFAULT_PLAY_WITH;
  private current: Handedness = DEFAULT_HAND;
  private currentCameraPreview = DEFAULT_CAMERA_PREVIEW;
  private currentPitch: PitchClass = DEFAULT_PITCH;
  private currentScale: ScaleType = DEFAULT_SCALE;
  private currentLayout: LayoutKind = DEFAULT_LAYOUT;
  private currentSensitivity = DEFAULT_SENSITIVITY;
  private currentSound: SoundPreset = DEFAULT_SOUND;
  private readonly playWithListeners = new Set<(mode: PlayMode) => void>();
  private readonly listeners = new Set<HandListener>();
  private readonly cameraPreviewListeners = new Set<CameraPreviewListener>();
  private readonly pitchListeners = new Set<(pitch: PitchClass) => void>();
  private readonly scaleListeners = new Set<(scale: ScaleType) => void>();
  private readonly layoutListeners = new Set<(layout: LayoutKind) => void>();
  private readonly sensitivityListeners = new Set<
    (sensitivity: number) => void
  >();

  private readonly soundListeners = new Set<SoundListener>();

  private readonly changeListeners = new Set<() => void>();

  constructor(
    private readonly storage: SettingsStorage = new CookieSettingsStorage(),
  ) {
    this.restore();
  }

  /** What plays the instrument: the hand, or the head and mouth. */
  get playWith(): PlayMode {
    return this.currentPlayWith;
  }

  /** The hand that plays the instrument. */
  get hand(): Handedness {
    return this.current;
  }

  get cameraPreview(): boolean {
    return this.currentCameraPreview;
  }

  /** The root note of the scale. */
  get pitch(): PitchClass {
    return this.currentPitch;
  }

  /** The scale used by the instrument. */
  get scale(): ScaleType {
    return this.currentScale;
  }

  /** The layout of the instrument page. */
  get layout(): LayoutKind {
    return this.currentLayout;
  }

  get sensitivity(): number {
    return this.currentSensitivity;
  }

  get sound(): SoundPreset {
    return this.currentSound;
  }

  setPlayWith(mode: PlayMode): void {
    if (mode === this.currentPlayWith) return;
    this.currentPlayWith = mode;
    this.persist();
    for (const listener of [...this.playWithListeners]) listener(mode);
  }

  /** Changes the hand and tells every listener. Does nothing if the hand is the same. */
  setHand(hand: Handedness): void {
    if (hand === this.current) return;
    this.current = hand;
    this.persist();
    for (const listener of [...this.listeners]) listener(hand);
  }

  setCameraPreview(visible: boolean): void {
    if (visible === this.currentCameraPreview) return;
    this.currentCameraPreview = visible;
    this.persist();
    for (const listener of [...this.cameraPreviewListeners]) listener(visible);
  }

  setPitch(pitch: PitchClass): void {
    if (pitch === this.currentPitch) return;
    this.currentPitch = pitch;
    this.persist();
    for (const listener of [...this.pitchListeners]) listener(pitch);
  }

  setScale(scale: ScaleType): void {
    if (scale === this.currentScale) return;
    this.currentScale = scale;
    this.persist();
    for (const listener of [...this.scaleListeners]) listener(scale);
  }

  setLayout(layout: LayoutKind): void {
    if (layout === this.currentLayout) return;
    this.currentLayout = layout;
    this.persist();
    for (const listener of [...this.layoutListeners]) listener(layout);
  }

  setSensitivity(sensitivity: number): void {
    if (!Number.isFinite(sensitivity)) return;
    const value = Math.min(1, Math.max(0, sensitivity));
    if (value === this.currentSensitivity) return;
    this.currentSensitivity = value;
    this.persist();
    for (const listener of [...this.sensitivityListeners]) listener(value);
  }

  setSound(sound: SoundPreset): void {
    if (sound === this.currentSound) return;
    this.currentSound = sound;
    this.persist();
    for (const listener of [...this.soundListeners]) listener(sound);
  }

  /**
   * Goes back to the default settings, telling every listener that changes (used when logging out, US-E1-05).
   * It reuses the setters, so the pages and the instrument update exactly as after a change by the player.
   */
  reset(): void {
    this.setPlayWith(DEFAULT_PLAY_WITH);
    this.setHand(DEFAULT_HAND);
    this.setCameraPreview(DEFAULT_CAMERA_PREVIEW);
    this.setPitch(DEFAULT_PITCH);
    this.setScale(DEFAULT_SCALE);
    this.setLayout(DEFAULT_LAYOUT);
    this.setSensitivity(DEFAULT_SENSITIVITY);
    this.setSound(DEFAULT_SOUND);
  }

  /**
   * Applies a whole set of settings at once (the ones saved in the account, US-E5-07).
   * It reuses the setters, so the pages and the instrument update exactly as after a change by the player.
   */
  apply(settings: PlayerSettings): void {
    this.setPlayWith(settings.playWith);
    this.setHand(settings.hand);
    this.setCameraPreview(settings.cameraPreview);
    this.setPitch(settings.pitch);
    this.setScale(settings.scale);
    this.setLayout(settings.layout);
    this.setSensitivity(settings.sensitivity);
    this.setSound(settings.sound);
  }

  /** Tells the listener after any setting changes, whichever it is. Returns a function that removes the listener. */
  subscribeChanges(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribePlayWith(listener: (mode: PlayMode) => void): () => void {
    this.playWithListeners.add(listener);
    return () => this.playWithListeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribe(listener: HandListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribeCameraPreview(listener: CameraPreviewListener): () => void {
    this.cameraPreviewListeners.add(listener);
    return () => this.cameraPreviewListeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribePitch(listener: (pitch: PitchClass) => void): () => void {
    this.pitchListeners.add(listener);
    return () => this.pitchListeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribeScale(listener: (scale: ScaleType) => void): () => void {
    this.scaleListeners.add(listener);
    return () => this.scaleListeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribeLayout(listener: (layout: LayoutKind) => void): () => void {
    this.layoutListeners.add(listener);
    return () => this.layoutListeners.delete(listener);
  }

  /** Returns a function that removes the listener. */
  subscribeSensitivity(listener: (sensitivity: number) => void): () => void {
    this.sensitivityListeners.add(listener);
    return () => this.sensitivityListeners.delete(listener);
  }

  subscribeSound(listener: SoundListener): () => void {
    this.soundListeners.add(listener);
    return () => this.soundListeners.delete(listener);
  }

  /** All the settings at once, for saving them (cookie, account). */
  get settings(): PlayerSettings {
    return {
      playWith: this.currentPlayWith,
      hand: this.current,
      cameraPreview: this.currentCameraPreview,
      pitch: this.currentPitch,
      scale: this.currentScale,
      layout: this.currentLayout,
      sensitivity: this.currentSensitivity,
      sound: this.currentSound,
    };
  }

  private restore(): void {
    // Forgiving: a missing or broken cookie, or one with old or invalid values, gives the defaults for those settings.
    const saved = fromSaved(parseSaved(this.storage.load()));
    this.currentPlayWith = saved.playWith;
    this.current = saved.hand;
    this.currentCameraPreview = saved.cameraPreview;
    this.currentPitch = saved.pitch;
    this.currentScale = saved.scale;
    this.currentLayout = saved.layout;
    this.currentSensitivity = saved.sensitivity;
    this.currentSound = saved.sound;
  }

  /** Called by every setter after a real change: saves the cookie and tells the change listeners. */
  private persist(): void {
    this.storage.save(JSON.stringify(toSaved(this.settings)));
    for (const listener of [...this.changeListeners]) listener();
  }
}
