// Everything the domain package offers to the other packages is exported from here.

// Exports music related types and classes.
export { DEGREES, isDegree } from './music/Degree';
export type { Degree } from './music/Degree';
export { PITCH_CLASSES } from './music/PitchClass';
export type { PitchClass } from './music/PitchClass';
export { Scale } from './music/Scale';
export { ScaleType } from './music/ScaleType';
export { SoundPreset } from './music/SoundPreset';
export type { Waveform } from './music/SoundPreset';

export type { Point } from './geometry/Point';
export type { Layout } from './layouts/Layout';
export type { LayoutKind } from './layouts/Layout';
export { SingleBoxLayout } from './layouts/SingleBoxLayout';
export { PadGridLayout } from './layouts/PadGridLayout';
export { TwoColumnLayout } from './layouts/TwoColumnLayout';
// PianoLayout is exported with its key descriptions so the web package can render the full keyboard.
export { PianoLayout } from './layouts/PianoLayout';
export type { PianoKey } from './layouts/PianoLayout';
export type { Region } from './layouts/Region';

export type { Handedness, Landmark, TrackedHand } from './hand/TrackedHand';
export type { HandFeatures } from './hand/HandFeatures';
export { HandFeatureExtractor } from './hand/HandFeatureExtractor';
export { HandLandmark, LANDMARK_COUNT } from './hand/HandLandmark';
export { pickHand } from './hand/pickHand';

export type { TrackedFace } from './head/TrackedFace';
export type { HeadFeatures } from './head/HeadFeatures';
export { HeadFeatureExtractor } from './head/HeadFeatureExtractor';
export { DEFAULT_HEAD_CALIBRATION, HeadCalibration, headCalibrationForSensitivity, headYawRange } from './head/HeadCalibration';
export { STRAIGHT_AHEAD } from './head/HeadCalibration';
export type { HeadPose } from './head/HeadCalibration';

export { CalibrationProfile, DEFAULT_CALIBRATION_PROFILE, DEFAULT_SENSITIVITY, calibrationForSensitivity } from './calibration/CalibrationProfile';
export { ControlCalibration } from './calibration/ControlCalibration';
export { PointerSmoother, smoothingFor } from './calibration/PointerSmoother';
export type { HandControls } from './calibration/HandControls';

export { DEFAULT_VOLUME_THRESHOLD, Instrument } from './instrument/Instrument';
export type { InstrumentFrame, NoteChange } from './instrument/InstrumentFrame';

export { isValidEmail, normalizeEmail } from './accounts/EmailAddress';
export { checkPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './accounts/PasswordRules';
export type { PasswordProblem } from './accounts/PasswordRules';
export { LoginAttemptPolicy } from './accounts/LoginAttemptPolicy';

export {
  checkSaved,
  DEFAULT_PLAYER_SETTINGS,
  fromSaved,
  playingSensitivity,
  SAVED_SETTINGS_VERSION,
  toSaved,
} from './settings/PlayerSettings';
export type { PlayerSettings, PlayMode, SavedSettings } from './settings/PlayerSettings';
export { cameraToView, type Size } from './calibration/cameraToView';
