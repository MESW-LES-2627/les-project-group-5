import './styles.css';
import {
  DEFAULT_CALIBRATION_PROFILE,
  calibrationForSensitivity,
  HandFeatureExtractor,
  HeadFeatureExtractor,
  Instrument,
  TwoColumnLayout,
  PadGridLayout,
  PianoLayout,
  Scale,
  type Layout,
  type LayoutKind,
  type PlayMode,
  playingSensitivity,
  CalibrationProfile,
  ControlCalibration,
} from '@instrument/domain';
import { ApiClient } from './api/ApiClient';
import { SoundOutput } from './audio/SoundOutput';
import { WebAudioSynth } from './audio/WebAudioSynth';
import { Camera, CameraError, type CameraProblem } from './camera/Camera';
import { InstrumentLoop } from './instrument/InstrumentLoop';
import { HeadInput } from './instrument/HeadInput';
import { InstrumentPage } from './pages/InstrumentPage';
import { MediaPipeHandTracker } from './tracking/MediaPipeHandTracker';
import { MediaPipeFaceTracker } from './tracking/MediaPipeFaceTracker';
import { SettingsStore } from './settings/SettingsStore';
import { SettingsSync } from './settings/SettingsSync';
import { SettingsPage } from './pages/SettingsPage';
import { GamePage } from './pages/GamePage';
import { loadExerciseConfigurations } from './game/exerciseData';
import { GamePlaybackController } from './game/GamePlaybackController';
import { MelodyPlayback } from './game/MelodyPlayback';
import { GameProgressController } from './game/GameProgressController';
import { SignUpPage } from './pages/SignUpPage';
import { ConfirmEmailPage } from './pages/ConfirmEmailPage';
import { LoginPage } from './pages/LoginPage';
import { ResendConfirmationPage } from './pages/ResendConfirmationPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';

// Composition root: the only place that creates the concrete classes and connects them.
// Everything else receives what it needs through its constructor.

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Missing #app element');

// The session check starts asynchronously. Keep track of when it finishes so a guest is not
// redirected from the Game page before we know whether they are actually logged in.
let loggedInEmail: string | null = null, accountStatusResolved = false;

// All screens stay mounted and only one is visible. Removing the instrument page would destroy
// the video and stop the camera, so the player would have to press Start again after every visit to another page.
const instrumentRoot = document.createElement('div');
const settingsRoot = document.createElement('div');
const signUpRoot = document.createElement('div');
const confirmEmailRoot = document.createElement('div');
const loginRoot = document.createElement('div');
const resendConfirmationRoot = document.createElement('div');
const forgotPasswordRoot = document.createElement('div');
const resetPasswordRoot = document.createElement('div');
const screens = [
  instrumentRoot,
  settingsRoot,
  signUpRoot,
  confirmEmailRoot,
  loginRoot,
  forgotPasswordRoot,
  resetPasswordRoot,
  resendConfirmationRoot,
];
root.append(...screens);

// Each address after "#" shows one screen. Any other address shows the instrument.
// Some addresses carry values after "?" (like the token in #/confirm-email?token=...), so only the part before it counts.
const ROUTES: Record<string, HTMLElement> = {
  '#/settings': settingsRoot,
  '#/game': instrumentRoot,
  '#/sign-up': signUpRoot,
  '#/confirm-email': confirmEmailRoot,
  '#/login': loginRoot,
  '#/resend-confirmation': resendConfirmationRoot,
  '#/forgot-password': forgotPasswordRoot,
  '#/reset-password': resetPasswordRoot,
};
const routePath = (): string => location.hash.split('?')[0];
const routeParameter = (name: string): string => new URLSearchParams(location.hash.split('?')[1] ?? '').get(name) ?? '';
const currentScreen = (): HTMLElement => ROUTES[routePath()] ?? instrumentRoot;
const onInstrument = (): boolean => currentScreen() === instrumentRoot;

const showRoute = () => {
  const visible = currentScreen();
  for (const screen of screens) screen.hidden = screen !== visible;
};
showRoute();

// The instrument starts with 8 notes in a zigzag of two rows. Key and scale come from the settings.
const settings = new SettingsStore();
let currentScale = new Scale(settings.pitch, settings.scale);
const mobileLayoutQuery = window.matchMedia('(max-width: 720px)');

// Keep layout selection here so the instrument loop uses the same Layout interface for pads and piano keys.
const LAYOUTS: Record<LayoutKind, () => Layout> = {
  'pad-grid': () => (mobileLayoutQuery.matches ? new TwoColumnLayout() : new PadGridLayout()),
  piano: () => new PianoLayout(),
};

let layout: Layout = LAYOUTS[settings.layout]();

const page = new InstrumentPage(instrumentRoot);
const settingsPage = new SettingsPage(settingsRoot);
const gamePage = new GamePage(instrumentRoot);
const visibleScale = () => (gamePage.isVisible && gamePage.scale ? gamePage.scale : currentScale);
const showCurrentCells = () => {
  if (gamePage.isVisible && !gamePage.hasExercise) {
    // Do not display notes from Instrument settings as if they came from a Game exercise.
    page.clearCells();
    return;
  }
  page.showCells(layout, visibleScale());
};
gamePage.onExerciseChange(showCurrentCells);
const signUpPage = new SignUpPage(signUpRoot);
const confirmEmailPage = new ConfirmEmailPage(confirmEmailRoot);
const loginPage = new LoginPage(loginRoot);
const resendConfirmationPage = new ResendConfirmationPage(resendConfirmationRoot);
const forgotPasswordPage = new ForgotPasswordPage(forgotPasswordRoot);
const resetPasswordPage = new ResetPasswordPage(resetPasswordRoot);
const tracker = new MediaPipeHandTracker();
// Head mode (US-E7-02): the face tracker replaces the hand tracker when the player chooses "Play with: Head"
// (US-E7-03). Only the model of the chosen mode is loaded and run: each one is a few MB and slows down a phone.
const faceTracker = new MediaPipeFaceTracker();
const headInput = new HeadInput(faceTracker, new HeadFeatureExtractor());
const activeTracker = () => (settings.playWith === 'head' ? faceTracker : tracker);
const trackingName = () => (settings.playWith === 'head' ? 'Face tracking' : 'Hand tracking');
const synth = new WebAudioSynth();
synth.setPreset(settings.sound);
const soundPreview = new MelodyPlayback(synth);
const camera = new Camera();
const instrument = new Instrument(layout);
const loop = new InstrumentLoop(
  tracker,
  new HandFeatureExtractor(),
  DEFAULT_CALIBRATION_PROFILE,
  instrument,
  page.video,
  settings.hand,
);
loop.setHeadInput(settings.playWith === 'head' ? headInput : null);
page.setHeadMode(settings.playWith === 'head');
const sound = new SoundOutput(synth, currentScale);
loop.subscribe((frame) => {
  // Allow stop frames through even after a result is complete so a held note can be released.
  if (gamePage.isVisible && !gamePage.canRespond && frame.change.kind !== 'stop') return;
  sound.onFrame(frame);
});
loop.subscribe((frame) => {
  if (!gamePage.isPlayingMelody) page.render(frame);
});

let instrumentStarted = false;
// Trackers that failed while running: the next time one is loaded, it is reset first and retries on the CPU.
// One per tracker, because the player may switch mode before pressing Try again.
const trackersToReset = new Set<MediaPipeHandTracker | MediaPipeFaceTracker>();
// False while the model of a newly chosen play mode loads, so the loop never asks a tracker that isn't ready.
let trackerReady = true;
const gamePlayback = new GamePlaybackController(
  synth,
  gamePage,
  page,
  instrument,
  loop,
  sound,
  () => instrumentStarted && trackerReady,
  onInstrument,
);
const syncGameMode = () => {
  // The Game screen shares the instrument stage, but guests must not enter its exercise mode.
  const gameVisible = routePath() === '#/game' && loggedInEmail !== null;
  gamePage.setVisible(gameVisible);
  const scale = visibleScale();
  sound.setScale(scale);
  showCurrentCells();
  page.showInfo(scale, settings.hand);
};
syncGameMode();

const handleRouteChange = (event?: HashChangeEvent) => {
  const previousRoute = event ? new URL(event.oldURL).hash.split('?')[0] : '';
  if (previousRoute === '#/settings' && routePath() !== '#/settings') soundPreview.cancel();
  const instrumentVisible = onInstrument();
  const gameVisible = routePath() === '#/game' && loggedInEmail !== null;
  if (!gameVisible) gameProgress.noteStopped();
  gamePlayback.syncRoute(instrumentVisible, gameVisible);
  showRoute();
  syncGameMode();
  // Wait for the session lookup before redirecting, so a returning player can still open Game directly.
  if (accountStatusResolved && loggedInEmail === null && routePath() === '#/game') location.hash = '#/login';
};
addEventListener('hashchange', handleRouteChange);

// The JSON file supplies the exercises; player progress selects the first incomplete one.
void loadExerciseConfigurations()
  .then((exercises) => {
    gameProgress.setExercises(exercises);
    syncGameMode();
  })
  .catch((error: unknown) => {
    console.error('Could not load exercise configurations.', error);
    gameProgress.showExerciseLoadError(error instanceof Error ? error.message : String(error));
  });
/** Stops the camera and the instrument after a tracking problem, and offers Try again. */
const stopTracking = (message: string) => {
  loop.stop();
  instrument.update(null);
  sound.stop();
  camera.stop(page.video);
  instrumentStarted = false;
  trackersToReset.add(activeTracker());
  page.setStatus(message);
  page.showStart('Try again');
};
loop.subscribeError((error) => {
  console.error('Instrument tracking stopped unexpectedly.', error);
  stopTracking(`${trackingName()} stopped. Press Try again to restart.`);
});

const applyLayout = () => {
  instrument.update(null); // release the held note first, so the instrument and the sound agree
  if (instrumentStarted) sound.stop(); // before Start the synth isn't initialized and nothing is sounding
  layout = LAYOUTS[settings.layout]();
  instrument.setLayout(layout);
  showCurrentCells();
};
mobileLayoutQuery.addEventListener('change', applyLayout);
settings.subscribeLayout(applyLayout);

settingsPage.setLayout(settings.layout);
settingsPage.onLayoutChange((kind) => settings.setLayout(kind));

settingsPage.setHand(settings.hand);
page.setHand(settings.hand);
settingsPage.onHandChange((hand) => settings.setHand(hand));
settings.subscribe((hand) => {
  loop.setDominantHand(hand);
  page.setHand(hand);
});
settingsPage.setCameraPreview(settings.cameraPreview);
page.setCameraPreviewVisible(settings.cameraPreview);
settingsPage.onCameraPreviewChange((visible) =>
  settings.setCameraPreview(visible));
settings.subscribeCameraPreview((visible) =>
  page.setCameraPreviewVisible(visible));

// One function rebuilds the scale from both settings, so it never works from a half-updated state.
const applyScale = () => {
  currentScale = new Scale(settings.pitch, settings.scale);
  const scale = visibleScale();
  sound.setScale(scale);
  showCurrentCells();
  page.showInfo(scale, settings.hand);
};
settings.subscribePitch(applyScale);
settings.subscribeScale(applyScale);

settingsPage.setPitch(settings.pitch);
settingsPage.setScale(settings.scale);
settingsPage.onPitchChange((pitch) => settings.setPitch(pitch));
settingsPage.onScaleChange((scale) => settings.setScale(scale));

settingsPage.setSound(settings.sound);
settingsPage.onSoundChange((sound) => {
  // Keep the preview in the browser's user-initiated change handler so audio can start.
  soundPreview.cancel();
  settings.setSound(sound);
  void soundPreview.play(
    new Scale(settings.pitch, settings.scale),
    [1, 3, 5, 8],
    () => {},
    () => {},
    (error: unknown) => console.error('Could not play the sound preview.', error),
  );
});
settings.subscribeSound((sound) => {
  synth.setPreset(sound);
  settingsPage.setSound(sound);
});

// The slider only applies to head mode; the hand always plays at the default sensitivity (playingSensitivity).
const applySensitivity = () => {
  const sensitivity = playingSensitivity(settings);
  // The pointer follows the finger exactly (range 0 to 1), so the note plays where you see the finger.
  // Only the volume range still depends on the sensitivity.
  const volume = calibrationForSensitivity(sensitivity).openness;
  loop.setCalibrationProfile(
    new CalibrationProfile(new ControlCalibration(0, 1), new ControlCalibration(0, 1), volume),
  );
  loop.setSensitivity(sensitivity);
  headInput.setSensitivity(sensitivity);
};
applySensitivity();
settings.subscribeSensitivity(applySensitivity);

settingsPage.setSensitivity(settings.sensitivity);
settingsPage.onSensitivityChange((sensitivity) => settings.setSensitivity(sensitivity));

// Keep the settings page in step when the settings change from elsewhere (for example back to the defaults on log out).
settings.subscribe((hand) => settingsPage.setHand(hand));
settings.subscribeCameraPreview((visible) => settingsPage.setCameraPreview(visible));
settings.subscribePitch((pitch) => settingsPage.setPitch(pitch));
settings.subscribeScale((scale) => settingsPage.setScale(scale));
settings.subscribeLayout((kind) => settingsPage.setLayout(kind));
settings.subscribeSensitivity((sensitivity) => settingsPage.setSensitivity(sensitivity));

/** Loads the model of the chosen play mode, after resetting its tracker if it failed before. */
const initActiveTracker = (): Promise<void> => {
  const active = activeTracker();
  if (trackersToReset.delete(active)) active.resetForRetry();
  return active.init();
};

// Start loading the tracking model right away, so Start is quicker. Errors are shown when Start is pressed.
const preloadTracker = () => {
  initActiveTracker().catch((error: unknown) => {
    console.error(`Could not preload the ${trackingName().toLowerCase()} model.`, error);
  });
};
preloadTracker();

// Switching between hand and head (US-E7-03). Before Start, only the new model is preloaded.
// While playing, the loop pauses until the new model is loaded, then goes on with the same camera.
const applyPlayWith = async (mode: PlayMode) => {
  if (mode === 'head') headInput.recentre(); // the player is looking at the screen when they switch
  loop.setHeadInput(mode === 'head' ? headInput : null);
  page.setHeadMode(mode === 'head');
  if (!instrumentStarted) {
    preloadTracker();
    return;
  }
  trackerReady = false;
  loop.stop();
  instrument.update(null);
  sound.stop();
  try {
    await initActiveTracker();
  } catch (error) {
    if (settings.playWith !== mode) return; // the player switched again while this one was loading
    console.error('Could not load the tracking model.', error);
    trackerReady = true;
    stopTracking(`${trackingName()} could not be loaded. Check your connection, then press Try again.`);
    return;
  }
  if (settings.playWith !== mode) return;
  trackerReady = true;
  if (onInstrument()) loop.start();
};
settingsPage.setPlayWith(settings.playWith);
settingsPage.onPlayWithChange((mode) => settings.setPlayWith(mode));
settings.subscribePlayWith((mode) => {
  settingsPage.setPlayWith(mode);
  applySensitivity();
  void applyPlayWith(mode);
});

// Show whether the server and its database are reachable. The instrument works either way;
// they are only needed for accounts and saved data.
const SERVER_CHECK_INTERVAL_MS = 10_000;
const api = new ApiClient();
const gameProgress = new GameProgressController(api, gamePage, () => gamePlayback.stopCurrentNote());
loop.subscribe((frame) => {
  if (frame.change.kind === 'stop') {
    gameProgress.noteStopped();
    return;
  }
  if (!gamePage.canRespond || frame.change.kind !== 'start' || !gamePage.scale) return;
  void gameProgress.acceptNote(gamePage.scale.noteNameOf(frame.change.degree));
});
// While logged in, the settings are loaded from and saved to the account (US-E5-07).
const settingsSync = new SettingsSync(settings, api, (visible) => settingsPage.showSaveProblem(visible));
const checkServer = async () => {
  const health = await api.checkHealth();
  page.setHealthStatus(health);
  settingsPage.setServerStatus(health.server);
};
void checkServer();
setInterval(checkServer, SERVER_CHECK_INTERVAL_MS);

signUpPage.onSubmit((email, password) => api.signUp(email, password));

// The token is read when the button is clicked, from the link that opened the page.
confirmEmailPage.onConfirm(() => api.confirmEmail(routeParameter('token')));
addEventListener('hashchange', () => {
  if (currentScreen() === confirmEmailRoot) confirmEmailPage.reset();
});

// "Didn't get the email?" (US-E1-03): an empty form on every visit.
resendConfirmationPage.onSubmit((email) => api.resendConfirmation(email));
addEventListener('hashchange', () => {
  if (currentScreen() === resendConfirmationRoot) resendConfirmationPage.reset();
});

forgotPasswordPage.onSubmit((email) => api.requestPasswordReset(email));
addEventListener('hashchange', () => {
  if (currentScreen() === forgotPasswordRoot) forgotPasswordPage.reset();
});

resetPasswordPage.onSubmit((password) => api.resetPassword(routeParameter('token'), password));
addEventListener('hashchange', () => {
  if (currentScreen() === resetPasswordRoot) resetPasswordPage.reset();
});

// ---------- Logging in and out (US-E1-04, US-E1-05) ----------

/** Starts loading and saving the account's settings when a player logs in, and stops it when they leave. */
const syncAccountSettings = (email: string | null) => {
  if (email === null) settingsSync.stop();
  else if (loggedInEmail === null) void settingsSync.start();
};

/** Shows "Log in / Sign up" to a guest and "Log out" to a logged-in player, in every page's header. */
const showAccount = (email: string | null, syncRoute = true) => {
  syncAccountSettings(email);
  loggedInEmail = email;
  accountStatusResolved = true;
  for (const links of document.querySelectorAll<HTMLElement>('.guest-links')) links.hidden = email !== null;
  for (const links of document.querySelectorAll<HTMLElement>('.user-links')) links.hidden = email === null;
  // The Game link is available only after the session check confirms a signed-in player.
  for (const link of document.querySelectorAll<HTMLElement>('.game-link')) link.hidden = email === null;
  if (email === null) {
    gameProgress.clearProgress();
  } else {
    void gameProgress.loadProgress();
  }
  // A logged-in player who opens the login page goes to the instrument instead.
  if (email !== null && routePath() === '#/login') location.hash = '#/';
  else if (syncRoute) handleRouteChange();
};

// After logging in, the player goes back to the page they were on before opening the login page.
// Account pages are not worth going back to, so those lead to the instrument.
const NO_RETURN_ROUTES = new Set(['#/login', '#/sign-up', '#/confirm-email', '#/resend-confirmation', '#/forgot-password', '#/reset-password']);
let returnTo = '#/';
addEventListener('hashchange', (event) => {
  if (routePath() !== '#/login') return;
  if (loggedInEmail !== null) {
    location.hash = '#/';
    return;
  }
  const previous = new URL(event.oldURL).hash;
  returnTo = previous && !NO_RETURN_ROUTES.has(previous.split('?')[0]) ? previous : '#/';
});

loginPage.onSubmit(async (email, password) => {
  const answer = await api.logIn(email, password);
  if (answer.kind === 'logged-in') {
    showAccount(answer.email);
    location.hash = returnTo;
  }
  return answer;
});

// Every page's header has a Log out button, so one listener on the document handles them all.
document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element) || !event.target.closest('.log-out')) return;
  if (!(await api.logOut())) return;
  // Back to a guest with the default settings, on the instrument page (US-E1-05).
  // Stop saving to the account first, or the defaults would be saved there.
  settingsSync.stop();
  settings.reset();
  location.hash = '#/';
  showAccount(null, false);
});

void api.currentUser().then(showAccount);

const CAMERA_MESSAGES: Record<CameraProblem, string> = {
  denied:
    'Camera access is blocked. Allow the camera in your browser (icon in the address bar), then press Try again.',
  'not-found': 'No camera found. Connect a camera, then press Try again.',
  unsupported:
    'This page can’t use the camera. Open it from localhost or an https:// address.',
  unknown:
    'The camera could not be started. Close other apps that use it, then press Try again.',
};

page.onStart(async () => {
  page.setStartEnabled(false);
  try {
    // Audio must be unlocked inside the click, before anything else is awaited.
    await synth.start();
    page.setStatus('Opening the camera…');
    await camera.open(page.video);
    // The player may switch between hand and head while a model loads: wait for the model of the mode chosen now.
    let loaded;
    do {
      loaded = activeTracker();
      page.setStatus(`Loading ${trackingName().toLowerCase()}…`);
      await initActiveTracker();
    } while (loaded !== activeTracker());
  } catch (error) {
    camera.stop(page.video);
    page.setStatus(
      error instanceof CameraError
        ? CAMERA_MESSAGES[error.problem]
        : `${trackingName()} could not be loaded. Check your connection, then press Try again.`,
    );
    page.showStart('Try again');
    return;
  }
  page.hideStart();
  page.setStatus('');
  headInput.recentre(); // the player is looking at the screen after pressing Start
  instrumentStarted = true;
  if (onInstrument()) loop.start();
});
