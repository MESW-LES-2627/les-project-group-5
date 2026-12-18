import { DEFAULT_SENSITIVITY } from '../calibration/CalibrationProfile';
import type { Handedness } from '../hand/TrackedHand';
import type { LayoutKind } from '../layouts/Layout';
import { PITCH_CLASSES, type PitchClass } from '../music/PitchClass';
import { ScaleType } from '../music/ScaleType';
import { SoundPreset } from '../music/SoundPreset';

/** What plays the instrument: the dominant hand, or the head and mouth (US-E7-02, US-E7-03). */
export type PlayMode = 'hand' | 'head';

/**
 * Everything the player can choose on the Settings page (US-E4-01 to US-E4-05).
 * The same type is used in the browser (the store and the cookie) and on the server (the account),
 * so all of them agree on what a setting is and which values are allowed.
 */
export interface PlayerSettings {
  playWith: PlayMode;
  hand: Handedness;
  cameraPreview: boolean;
  /** The root note of the scale. */
  pitch: PitchClass;
  scale: ScaleType;
  layout: LayoutKind;
  /** From Low (0) to High (1). */
  sensitivity: number;
  sound: SoundPreset;
}

/** The settings of a new player, and what a missing or broken saved setting falls back to. */
export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  playWith: 'hand',
  hand: 'Right',
  cameraPreview: true,
  pitch: 'C',
  scale: ScaleType.MAJOR,
  layout: 'pad-grid',
  sensitivity: DEFAULT_SENSITIVITY,
  sound: SoundPreset.SOFT,
};

/**
 * The sensitivity the instrument plays with. The player chooses it only for head mode, where the head's range
 * of movement differs a lot from person to person; the hand always plays at the default sensitivity.
 * The chosen value stays saved while playing with the hand, so it comes back when switching to the head.
 */
export function playingSensitivity(settings: Pick<PlayerSettings, 'playWith' | 'sensitivity'>): number {
  return settings.playWith === 'head' ? settings.sensitivity : DEFAULT_SENSITIVITY;
}

/**
 * The version of the saved form. Change it only if a setting changes meaning, not when one is added:
 * a new setting is simply missing in old saved settings, and fromSaved() gives it its default.
 */
export const SAVED_SETTINGS_VERSION = 1;

/** The settings as plain JSON, as they are saved in the cookie, sent to the server and stored in the account. */
export interface SavedSettings {
  version: number;
  playWith: PlayMode;
  hand: Handedness;
  cameraPreview: boolean;
  pitch: PitchClass;
  /** The scale's fixed id (ScaleType.id), never its display name. */
  scale: string;
  layout: LayoutKind;
  sensitivity: number;
  sound: string;
}

/** Every layout the player can choose. The Record makes TypeScript fail if a new LayoutKind is missing here. */
const LAYOUT_KINDS: Record<LayoutKind, true> = { 'pad-grid': true, piano: true };

const isPlayMode = (value: unknown): value is PlayMode => value === 'hand' || value === 'head';
const isHand = (value: unknown): value is Handedness => value === 'Left' || value === 'Right';
const isPitch = (value: unknown): value is PitchClass =>
  typeof value === 'string' && (PITCH_CLASSES as readonly string[]).includes(value);
const isLayout = (value: unknown): value is LayoutKind =>
  typeof value === 'string' && Object.keys(LAYOUT_KINDS).includes(value);
const isSensitivity = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const isSound = (value: unknown): value is string =>
  typeof value === 'string' && SoundPreset.fromId(value) !== undefined;

/** The settings in their saved form. */
export function toSaved(settings: PlayerSettings): SavedSettings {
  return {
    version: SAVED_SETTINGS_VERSION,
    playWith: settings.playWith,
    hand: settings.hand,
    cameraPreview: settings.cameraPreview,
    pitch: settings.pitch,
    scale: settings.scale.id,
    layout: settings.layout,
    sensitivity: settings.sensitivity,
    sound: settings.sound.id,
  };
}

/**
 * Reads saved settings, forgiving anything wrong: each missing or invalid setting gets its default,
 * and a value that isn't an object gives all the defaults. Used for data that may be old or edited
 * by hand (a cookie, the account), so a bad value never stops the app from starting.
 */
export function fromSaved(value: unknown): PlayerSettings {
  const saved = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_PLAYER_SETTINGS;
  return {
    // Settings saved before head mode existed have no playWith, so they keep playing with the hand.
    playWith: isPlayMode(saved.playWith) ? saved.playWith : defaults.playWith,
    hand: isHand(saved.hand) ? saved.hand : defaults.hand,
    cameraPreview: typeof saved.cameraPreview === 'boolean' ? saved.cameraPreview : defaults.cameraPreview,
    pitch: isPitch(saved.pitch) ? saved.pitch : defaults.pitch,
    scale: ScaleType.fromId(saved.scale) ?? defaults.scale,
    layout: isLayout(saved.layout) ? saved.layout : defaults.layout,
    sensitivity: readSensitivity(saved.sensitivity),
    sound: SoundPreset.fromId(saved.sound) ?? defaults.sound,
  };
}

/** A saved sensitivity: a number outside 0..1 is clamped; anything else gets the default. */
function readSensitivity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_PLAYER_SETTINGS.sensitivity;
  return Math.min(1, Math.max(0, value));
}

/**
 * Checks settings sent to the server, strictly: every setting must be there and valid.
 * Returns them as settings, or null if anything is wrong, so the server rejects the request
 * instead of saving a default the player never chose.
 */
export function checkSaved(value: unknown): PlayerSettings | null {
  if (typeof value !== 'object' || value === null) return null;
  const saved = value as Record<string, unknown>;
  const scale = ScaleType.fromId(saved.scale);
  const valid =
    isPlayMode(saved.playWith)
    && isHand(saved.hand)
    && typeof saved.cameraPreview === 'boolean'
    && isPitch(saved.pitch)
    && scale !== undefined
    && isLayout(saved.layout)
    && isSensitivity(saved.sensitivity)
    && isSound(saved.sound);
  return valid ? fromSaved(saved) : null;
}
