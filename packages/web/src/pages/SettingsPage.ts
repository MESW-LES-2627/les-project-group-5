import {
  PITCH_CLASSES,
  ScaleType,
  SoundPreset,
  type Handedness,
  type PitchClass,
  type LayoutKind,
  type PlayMode,
} from '@instrument/domain';
import { appHeader } from './appHeader';

const SCALE_OPTIONS: readonly { type: ScaleType; label: string }[] = ScaleType.ALL.map((type) => ({
  type,
  label: type.name,
}));

// SingleBoxLayout remains available as a domain prototype, but is intentionally not a player setting.
export const LAYOUT_OPTIONS: readonly { kind: LayoutKind; label: string }[] = [
  { kind: 'pad-grid', label: 'Pad grid' },
  { kind: 'piano', label: 'Piano' },
];

/** The settings screen. It only draws the choices and reports changes; it doesn't store anything. */
export class SettingsPage {
  private readonly playWithSelector: HTMLElement;
  private readonly handSection: HTMLElement;
  private readonly sensitivitySection: HTMLElement;
  private readonly handSelector: HTMLElement;
  private readonly pitchSelector: HTMLSelectElement;
  private readonly scaleSelector: HTMLSelectElement;
  private readonly layoutSelector: HTMLSelectElement;
  private readonly cameraPreviewInput: HTMLInputElement;
  private readonly serverStatus: HTMLElement;
  private readonly sensitivitySelector: HTMLInputElement;
  private readonly soundSelector: HTMLSelectElement;
  private readonly saveProblem: HTMLElement;

  constructor(root: HTMLElement) {
    // The option values for the scale are indexes into SCALE_OPTIONS, so this works
    // whatever the underlying values of ScaleType are.
    const pitchOptions = PITCH_CLASSES.map((p) => `<option value="${p}">${p}</option>`).join('');
    const scaleOptions = SCALE_OPTIONS.map((o, i) => `<option value="${i}">${o.label}</option>`).join('');
    const layoutOptions = LAYOUT_OPTIONS.map((o) => `<option value="${o.kind}">${o.label}</option>`).join('');
    const soundOptions = SoundPreset.ALL.map((sound) => `<option value="${sound.id}">${sound.name}</option>`).join('');
    // The play mode and hand choices use real radio buttons styled as the template's two-button switch,
    // so the keyboard and screen readers keep working without extra code.
    root.innerHTML = `
      <div class="app-shell">
        ${appHeader('settings')}
        <main class="settings-page">
          <div class="settings-heading">
            <a class="back-button" href="#/" aria-label="Back to instrument">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="m15 18-6-6 6-6" /></svg>
            </a>
            <div>
              <p>Customize your setup</p>
              <h1>Settings</h1>
            </div>
            <span class="status-light server-status">Server: checking…</span>
          </div>
          <p class="form-message settings-save-problem" role="status" aria-live="polite"></p>
          <div class="settings-panel">
            <section>
              <div class="section-title">
                <h2>Play with</h2>
                <p>Play with your hand, or turn your head and open your mouth.</p>
              </div>
              <fieldset class="segmented play-with-selector">
                <legend class="visually-hidden">Play with</legend>
                <label><input type="radio" name="play-with" value="hand" checked><span>Hand</span></label>
                <label><input type="radio" name="play-with" value="head"><span>Head</span></label>
              </fieldset>
            </section>
            <section class="hand-section">
              <div class="section-title">
                <h2>Dominant hand</h2>
                <p>Choose which hand controls the instrument.</p>
              </div>
              <fieldset class="segmented hand-selector">
                <legend class="visually-hidden">Hand</legend>
                <label><input type="radio" name="hand" value="Left"><span>Left hand</span></label>
                <label><input type="radio" name="hand" value="Right" checked><span>Right hand</span></label>
              </fieldset>
            </section>
            <section>
              <div class="section-title">
                <h2>Pitch and scale</h2>
                <p>Choose the root note and the type of scale.</p>
              </div>
              <div class="scale-controls">
                <label>Pitch <select class="root-select">${pitchOptions}</select></label>
                <label>Scale <select class="scale-type-select">${scaleOptions}</select></label>
              </div>
            </section>
            <section>
              <div class="section-title">
                <h2>Layout</h2>
                <p>Choose how the notes are arranged on the instrument page.</p>
              </div>
              <div class="scale-controls">
                <label>Layout <select class="layout-select">${layoutOptions}</select></label>
              </div>
            </section>
            <section>
              <div class="section-title">
                <h2>Sound</h2>
                <p>Choose the sound used by the instrument and game.</p>
              </div>
              <div class="scale-controls">
                <label>Sound <select class="sound-select">${soundOptions}</select></label>
              </div>
            </section>
            <!-- Hidden at first because the default play mode is the hand, which uses the default sensitivity. -->
            <section class="sensitivity-section" hidden>
              <div class="section-title">
                <h2>Sensitivity</h2>
                <p>How far your head has to turn to cover all the pads.</p>
              </div>
              <div class="slider">
                <span>Low</span>
                <input type="range" class="sensitivity-slider" min="0" max="100" step="1" value="50" aria-label="Sensitivity">
                <span>High</span>
              </div>
            </section>
            <section>
              <div class="section-title">
                <h2>Camera preview</h2>
                <p>Choose whether the camera image shows behind the cells.</p>
              </div>
              <label class="toggle">
                <input type="checkbox" name="preview" checked>
                <span>Show camera preview</span>
              </label>
            </section>
          </div>
          <a class="done-button" href="#/">Done</a>
        </main>
      </div>`;
    this.playWithSelector = find(root, '.play-with-selector');
    this.handSection = find(root, '.hand-section');
    this.sensitivitySection = find(root, '.sensitivity-section');
    this.handSelector = find(root, '.hand-selector');
    this.pitchSelector = find(root, '.root-select');
    this.scaleSelector = find(root, '.scale-type-select');
    this.cameraPreviewInput = find(root, '.toggle input[type="checkbox"]');
    this.layoutSelector = find(root, '.layout-select');
    this.serverStatus = find(root, '.server-status');
    this.sensitivitySelector = find(root, '.sensitivity-slider');
    this.soundSelector = find(root, '.sound-select');
    this.saveProblem = find(root, '.settings-save-problem');
  }

  /** Tells a logged-in player that their last change could not be saved to the account (US-E5-07, NFR-11). */
  showSaveProblem(visible: boolean): void {
    this.saveProblem.textContent = visible
      ? 'Your settings could not be saved to your account. They still apply on this page; the next change will try again.'
      : '';
  }

  setServerStatus(online: boolean): void {
    this.serverStatus.textContent = online ? 'Server: online' : 'Server: offline';
    this.serverStatus.classList.toggle('online', online);
  }

  /** Reports a play mode choice made by the user. */
  onPlayWithChange(handler: (mode: PlayMode) => void): void {
    this.playWithSelector.addEventListener('change', (event) => {
      const value = (event.target as HTMLInputElement).value;
      if (value !== 'hand' && value !== 'head') return;
      handler(value);
    });
  }

  /** Reports a hand choice made by the user. */
  onHandChange(handler: (hand: Handedness) => void): void {
    this.handSelector.addEventListener('change', (event) => {
      const value = (event.target as HTMLInputElement).value;
      if (value !== 'Left' && value !== 'Right') return;
      handler(value);
    });
  }

  /** Reports a camera preview choice made by the user. */
  onCameraPreviewChange(handler: (visible: boolean) => void): void {
    this.cameraPreviewInput.addEventListener('change', () => handler(this.cameraPreviewInput.checked));
  }

  /** Reports a pitch choice made by the user. */
  onPitchChange(handler: (pitch: PitchClass) => void): void {
    this.pitchSelector.addEventListener('change', () => {
      const value = this.pitchSelector.value as PitchClass;
      if (!PITCH_CLASSES.includes(value)) return;
      handler(value);
    });
  }

  /** Reports a scale choice made by the user. */
  onScaleChange(handler: (scale: ScaleType) => void): void {
    this.scaleSelector.addEventListener('change', () => {
      const index = parseInt(this.scaleSelector.value, 10);
      if (isNaN(index) || index < 0 || index >= SCALE_OPTIONS.length) return;
      handler(SCALE_OPTIONS[index].type);
    });
  }

  /** Reports a layout choice made by the user. */
  onLayoutChange(handler: (layout: LayoutKind) => void): void {
    this.layoutSelector.addEventListener('change', () => {
      const option = LAYOUT_OPTIONS.find((o) => o.kind === this.layoutSelector.value);
      if (option) handler(option.kind);
    });
  }

  /** Reports a sensitivity choice made by the user. */
  onSensitivityChange(handler: (sensitivity: number) => void): void {
    this.sensitivitySelector.addEventListener('input', () => handler(Number(this.sensitivitySelector.value) / 100));
  }

  /** Reports a sound choice made by the user. */
  onSoundChange(handler: (sound: SoundPreset) => void): void {
    this.soundSelector.addEventListener('change', () => {
      const sound = SoundPreset.fromId(this.soundSelector.value);
      if (sound) handler(sound);
    });
  }

  /**
   * Shows the play mode, and only the options that matter for it:
   * the dominant hand for the hand, the sensitivity for the head (the hand plays at the default sensitivity).
   */
  setPlayWith(mode: PlayMode): void {
    const input = this.playWithSelector.querySelector<HTMLInputElement>(`input[value="${mode}"]`);
    if (input) input.checked = true;
    this.handSection.hidden = mode === 'head';
    this.sensitivitySection.hidden = mode === 'hand';
  }

  /** Shows which hand is selected. */
  setHand(hand: Handedness): void {
    const input = this.handSelector.querySelector<HTMLInputElement>(`input[value="${hand}"]`);
    if (input) input.checked = true;
  }

  /** Shows whether the camera preview is selected. */
  setCameraPreview(visible: boolean): void {
    this.cameraPreviewInput.checked = visible;
  }

  /** Shows which pitch is selected. */
  setPitch(pitch: PitchClass): void {
    this.pitchSelector.value = pitch;
  }

  /** Shows which scale is selected. */
  setScale(scale: ScaleType): void {
    const index = SCALE_OPTIONS.findIndex((o) => o.type === scale);
    if (index >= 0) this.scaleSelector.value = index.toString();
  }

  /** Shows which layout is selected. */
  setLayout(layout: LayoutKind): void {
    this.layoutSelector.value = layout;
  }

  /** Shows the sensitivity. Setting `value` doesn't fire `input`. */
  setSensitivity(sensitivity: number): void {
    this.sensitivitySelector.value = String(Math.round(sensitivity * 100));
  }

  /** Shows which sound is selected. */
  setSound(sound: SoundPreset): void {
    this.soundSelector.value = sound.id;
  }
}

function find<T extends HTMLElement>(root: HTMLElement, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`SettingsPage: missing element ${selector}`);
  return element;
}
