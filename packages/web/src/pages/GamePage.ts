import { Scale } from '@instrument/domain';
import type { ExerciseProgressStatus, ExerciseProgressResult } from '../api/ApiClient';
import type { GameExercise } from '../game/exerciseData';
import { GameCompletionFeedback } from './GameCompletionFeedback';
import { GameFeedbackBanner, type FeedbackTone } from './GameFeedbackBanner';
import { GameLevelNavigation, type GameLevelNavigationState } from './GameLevelNavigation';
import { GameProgressIndicators } from './GameProgressIndicators';
import { availableLevels, exerciseStars, formatAttempts, isLevelUnlocked, MAX_STARS } from '../game/GameProgress';
/** Adds exercise controls to the shared instrument stage without creating another camera surface. */
export class GamePage {
  private exercise: GameExercise | null = null;
  private exerciseScale: Scale | null = null;
  private readonly stageArea: HTMLElement;
  private readonly controls: HTMLElement;
  private readonly levelNavigation: GameLevelNavigation;
  private readonly completionFeedback: GameCompletionFeedback;
  private readonly feedback = new GameFeedbackBanner();
  private progressIndicators: GameProgressIndicators | null = null;
  private readonly instrumentLink: HTMLAnchorElement;
  private readonly gameLink: HTMLAnchorElement;
  private visible = false;
  private progressSaving = false;
  /** Notes of the current attempt the player has already played correctly. */
  private notesPlayed = 0;
  private playbackState: 'ready' | 'playing' | 'responding' | 'finishing' = 'ready';
  private playHandler: (() => void) | null = null;
  private exercisePlayHandler: (() => void) | null = null;
  private exerciseChangeHandler: (() => void) | null = null;
  private restartHandler: (() => void) | null = null;
  private progressRetryHandler: (() => void) | null = null;
  private levelSelectHandler: ((level: number) => void) | null = null;
  private progressStatus: ExerciseProgressStatus | null = null;
  private readonly exerciseList: HTMLElement;
  private readonly levelInfoButton: HTMLButtonElement;
  private readonly levelInfoDialog: HTMLDialogElement;

  constructor(root: HTMLElement) {
    this.stageArea = find(root, '.stage-area');
    this.instrumentLink = find(root, 'nav a[href="#/"]');
    this.gameLink = find(root, 'nav a[href="#/game"]');

    this.controls = document.createElement('section');
    this.controls.className = 'game-controls';
    this.controls.hidden = true;
    this.controls.setAttribute('aria-label', 'Exercise controls');
    const stage = find(root, '.stage');
    // stage.append(this.controls);
    const mobileLayout = window.matchMedia('(max-width: 720px)');

    const placeGameControls = () => {
      if (mobileLayout.matches) {
        stage.before(this.controls);
      } else {
        stage.append(this.controls);
      }
    };

    placeGameControls();
    mobileLayout.addEventListener('change', placeGameControls);
    this.exerciseList = document.createElement('section');
    this.exerciseList.className = 'game-exercise-list';
    this.exerciseList.hidden = true;
    this.exerciseList.setAttribute('aria-label', 'Exercise overview');
    /**
     * create info level button and dialog for show levels
     */
    this.levelInfoButton = document.createElement('button');
    this.levelInfoButton.type = 'button';
    this.levelInfoButton.className = 'game-level-info-button';
    this.levelInfoButton.textContent = 'Level info';
    this.levelInfoButton.hidden = true;
    this.levelInfoButton.setAttribute('aria-haspopup', 'dialog');

    this.levelInfoDialog = document.createElement('dialog');
    this.levelInfoDialog.className = 'game-level-info-dialog';
    this.levelInfoDialog.setAttribute('aria-label', 'Exercise levels');

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.textContent = '×';
    closeButton.setAttribute('aria-label', 'Close level info');
    closeButton.className = 'game-level-info-close';

    this.levelInfoDialog.append(closeButton, this.exerciseList);

    this.stageArea.before(this.levelInfoDialog);
    this.levelInfoButton.addEventListener('click', () => {
      this.levelInfoDialog.showModal();
    });
    closeButton.addEventListener('click', () => {
      this.levelInfoDialog.close();
    });
    this.exerciseList.addEventListener('click', (event) => this.handleLevelSelectClick(event));

    this.controls.addEventListener('click', (event) => this.handleControlsClick(event));
    this.levelNavigation = new GameLevelNavigation(stage);
    // The completed-level notice hides the exercise controls, so it opens the level list itself.
    this.levelNavigation.onChooseLevel(() => this.levelInfoDialog.showModal());
    this.completionFeedback = new GameCompletionFeedback(stage);
    this.showLoading();
  }

  get scale(): Scale | null {
    return this.exerciseScale;
  }

  get hasExercise(): boolean {
    return this.exercise !== null;
  }

  get sequence(): GameExercise['sequence'] | null {
    return this.exercise?.sequence ?? null;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  get isPlayingMelody(): boolean {
    return this.playbackState === 'playing';
  }

  get canRespond(): boolean {
    return this.visible && this.playbackState === 'responding' && this.progressStatus !== 'failed';
  }

  onPlay(handler: () => void): void { this.playHandler = handler; }

  onExercisePlay(handler: () => void): void { this.exercisePlayHandler = handler; }

  onExerciseChange(handler: () => void): void { this.exerciseChangeHandler = handler; }

  onRestart(handler: () => void): void { this.restartHandler = handler; }

  onRepeatLevel(handler: (level: number) => void): void { this.levelNavigation.onRepeat(handler); }

  onProgressRetry(handler: () => void): void { this.progressRetryHandler = handler; }

  onLevelNavigate(handler: (direction: -1 | 1) => void): void { this.levelNavigation.onNavigate(handler); }

  onLevelSelect(handler: (level: number) => void): void { this.levelSelectHandler = handler; }

  setLevelNavigation(state: GameLevelNavigationState | null): void {
    this.levelNavigation.setState(state);
  }

  setExerciseList(
    exercises: readonly GameExercise[],
    results: readonly ExerciseProgressResult[],
    selectedId: string | null,
  ): void {
    this.exerciseList.replaceChildren();
    this.exerciseList.hidden = !this.visible || exercises.length === 0;
    const resultsById = new Map(results.map((result) => [result.exerciseId, result]));

    for (const level of availableLevels(exercises)) {
      const list = document.createElement('ul');
      const unlocked = isLevelUnlocked(level, exercises, results);
      const header = this.createLevelHeader(level, unlocked);

      for (const exercise of exercises.filter((entry) => entry.level === level)) {
        const id = String(exercise.id);
        const result = resultsById.get(id);
        const completed = result?.status === 'completed';
        const stars = exerciseStars(result);

        const item = document.createElement('li');
        const access = unlocked ? 'Unlocked' : 'Locked';
        const completion = completed ? 'Completed' : 'Not completed';
        const title = document.createElement('strong');
        title.textContent = exercise.title;

        const details = document.createElement('span');
        details.className = 'game-exercise-details';
        details.textContent = `${access} · ${completion} · ${stars}/${MAX_STARS} stars`;

        item.append(title, details);

        if (id === selectedId) item.setAttribute('aria-current', 'true');

        list.append(item);
      }

      const levelCard = document.createElement('section');
      levelCard.className = 'game-exercise-level';
      levelCard.append(header, list);
      this.exerciseList.append(levelCard);
    }
  }

  setExercise(exercise: GameExercise | null): void {
    this.clearCompletionFeedback();
    this.exercise = exercise;
    // The JSON parser has already checked the exercise; build its scale for the page and instrument layout.
    this.exerciseScale = exercise ? new Scale(exercise.key, exercise.scale) : null;
    this.playbackState = 'ready';
    this.progressStatus = exercise ? 'in-progress' : null;
    this.levelNavigation.clearNotice();
    this.renderControls();
    this.updateEmptyState();
    this.exerciseChangeHandler?.();
    if (exercise) {
      this.setProgressCount(0);
      this.setAttemptCount(0);
      this.setProgressStatus('in-progress');
      this.setPlaybackState('ready');
    }
  }

  showLevelLocked(level: number, prerequisiteLevel: number, exercises: readonly GameExercise[]): void {
    this.showLevelState(() => this.levelNavigation.showLocked(level, prerequisiteLevel, exercises));
  }

  showLevelCompleted(
    level: number,
    exercises: readonly GameExercise[],
    results: readonly ExerciseProgressResult[],
  ): void {
    this.showLevelState(() => this.levelNavigation.showCompleted(level, exercises, results));
  }

  private showLevelState(renderNotice: () => void): void {
    this.clearCompletionFeedback();
    this.exercise = null;
    this.exerciseScale = null;
    this.progressStatus = null;
    this.playbackState = 'ready';
    this.controls.replaceChildren();
    this.progressIndicators = null;
    this.updateActionState();
    renderNotice();
    this.updateEmptyState();
    this.exerciseChangeHandler?.();
  }

  showProgressLoadError(message: string): void {
    this.clearCompletionFeedback();
    this.exercise = null;
    this.exerciseScale = null;
    this.progressStatus = null;
    this.playbackState = 'ready';
    this.levelNavigation.clearNotice();
    this.renderMessage('Could not load progress', message, 'alert');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'game-retry';
    retry.textContent = 'Try again';
    find(this.controls, '.game-empty-message').append(retry);
    this.updateEmptyState();
    this.exerciseChangeHandler?.();
  }

  showLoading(): void {
    this.clearCompletionFeedback();
    this.exercise = null;
    this.exerciseScale = null;
    this.playbackState = 'ready';
    this.levelNavigation.clearNotice();
    // Keep loading distinct from "no exercise": the data request may still return an exercise.
    this.renderMessage('Loading exercise', 'Please wait while exercise data is loaded.', 'status');
    this.updateEmptyState();
    this.exerciseChangeHandler?.();
  }

  showLoadError(message: string): void {
    this.clearCompletionFeedback();
    this.exercise = null;
    this.exerciseScale = null;
    this.playbackState = 'ready';
    this.levelNavigation.clearNotice();
    this.renderMessage('Could not load exercises', message, 'alert');
    this.updateEmptyState();
    this.exerciseChangeHandler?.();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.levelInfoButton.hidden = !visible;

    if (!visible && this.levelInfoDialog.open) {
      this.levelInfoDialog.close();
    }
    this.exerciseList.hidden = !visible || this.exerciseList.childElementCount === 0;
    if (!visible) this.clearCompletionFeedback();
    this.stageArea.classList.toggle('game-mode', visible);
    this.updateEmptyState();
    this.controls.hidden = !visible;
    this.levelNavigation.setVisible(visible);
    this.instrumentLink.classList.toggle('active', !visible);
    this.gameLink.classList.toggle('active', visible);
    if (visible) {
      this.instrumentLink.removeAttribute('aria-current');
      this.gameLink.setAttribute('aria-current', 'page');
    } else {
      this.instrumentLink.setAttribute('aria-current', 'page');
      this.gameLink.removeAttribute('aria-current');
    }
  }

  setPlaybackState(state: 'ready' | 'playing' | 'responding' | 'finishing'): void {
    this.playbackState = state;
    const instructions = this.controls.querySelector<HTMLElement>('.game-instructions');
    const label = this.controls.querySelector<HTMLElement>('.game-play-label');
    if (!instructions || !label) {
      this.updateActionState();
      return;
    }

    const labels = {
      ready: 'Play melody',
      playing: 'Listen…',
      responding: 'Listen again',
      finishing: 'Finishing…',
    };
    const instructionText = {
      ready: 'Listen to the notes, then play them back in the same order.',
      playing: 'Listen to the notes, then play them back in the same order.',
      responding: 'Your turn: play the notes in the same order.',
      finishing: 'Release the last note to continue.',
    };
    label.textContent = labels[state];
    instructions.textContent = instructionText[state];
    this.updateActionState();
  }

  setProgressSaving(saving: boolean): void {
    this.progressSaving = saving;
    this.updateActionState();
  }

  setProgressCount(count: number): void {
    this.notesPlayed = count;
    this.progressIndicators?.setCount(count);
    this.updateActionState();
  }

  setAttemptCount(count: number): void {
    const attempts = this.controls.querySelector<HTMLElement>('.game-attempts');
    if (attempts) attempts.textContent = `Attempts: ${count} of 3`;
  }

  setBestAttemptCount(count: number | null): void {
    const best = this.controls.querySelector<HTMLElement>('.game-best-attempts');
    if (!best) return;
    best.hidden = count === null;
    best.textContent = count === null ? '' : `Best: completed in ${formatAttempts(count)}`;
  }

  setProgressStatus(status: ExerciseProgressStatus): void {
    this.progressStatus = status;
    const restartButton = this.controls.querySelector<HTMLButtonElement>('.game-restart');
    if (restartButton) restartButton.hidden = status !== 'failed';
    if (restartButton) restartButton.disabled = this.progressSaving;
    this.updateActionState();
    if (status === 'failed') this.setPlaybackState('ready');
  }

  /** Shows feedback in the banner above the controls; an empty message hides it. */
  showProgressMessage(message: string, tone: FeedbackTone = 'info'): void {
    this.feedback.show(message, tone);
  }

  showCompletionFeedback(message: string): void {
    this.showProgressMessage('');
    this.completionFeedback.show(message);
    const instructions = this.controls.querySelector<HTMLElement>('.game-instructions');
    if (instructions) instructions.textContent = 'Exercise completed.';
  }

  clearCompletionFeedback(): void { this.completionFeedback.clear(); }

  showPlaybackError(message: string): void {
    this.setPlaybackState('ready');
    const instructions = this.controls.querySelector<HTMLElement>('.game-instructions');
    if (instructions) instructions.textContent = `Could not play the melody: ${message}`;
  }

  private renderControls(): void {
    const exercise = this.exercise;
    const scale = this.exerciseScale;
    if (!exercise || !scale) {
      this.progressIndicators = null;
      // An empty JSON list is valid, so show an empty state instead of treating it as a load failure.
      this.renderMessage('No exercise loaded', 'An exercise will appear here when one is available.', 'status');
      return;
    }

    this.controls.innerHTML = `
      <div class="game-heading">
        <div class="game-level">
          <span>Level</span>
          <strong class="level-number"></strong>
        </div>
        <div class="game-title">
          <p class="exercise-title"></p>
          <p>Listen, remember, repeat</p>
          <p class="exercise-scale"></p>
        </div>
        <div class="game-heading-progress">
         <ol class="game-progress" aria-label="Notes to reproduce"></ol>
        </div>  
    </div>
      <div class="game-bottom">
        <div class="game-action">
          <p class="game-instructions">
            Listen to the notes, then play them back in the same order.
          </p>
          <div class="game-result">
            <p class="game-attempts"></p>
            <p class="game-best-attempts" hidden></p>
          </div>
          <button type="button" class="game-restart" hidden>Restart exercise</button>
          <button type="button" class="game-play">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
              <path d="m9 7 8 5-8 5Z" />
            </svg>
            <span class="game-play-label">Play melody</span>
          </button>
        </div>
      </div>`;
    // A new exercise starts without the previous exercise's message.
    this.feedback.clear();
    find(this.controls, '.game-bottom').prepend(this.feedback.element);
    find(this.controls, '.game-heading-progress').prepend(this.levelInfoButton);
    find(this.controls, '.level-number').textContent = String(exercise.level).padStart(2, '0');
    find(this.controls, '.exercise-title').textContent = exercise.title;
    find(this.controls, '.exercise-scale').textContent = `${scale.root} ${scale.type.name}`;
    this.progressIndicators = new GameProgressIndicators(find(this.controls, '.game-progress'), exercise.sequence);
  }

  /** Level title, plus a button to play the level when it is unlocked. */
  private createLevelHeader(level: number, unlocked: boolean): HTMLElement {
    const heading = document.createElement('h2');
    heading.textContent = `Level ${level}`;
    const header = document.createElement('div');
    header.className = 'game-exercise-level-header';
    header.append(heading);
    if (unlocked) header.append(this.createLevelSelectButton(level));
    return header;
  }

  private createLevelSelectButton(level: number): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'game-level-select';
    button.dataset.level = String(level);
    button.textContent = `Play level ${level}`;
    button.disabled = this.isLevelChangeBlocked();
    return button;
  }

  private handleLevelSelectClick(event: MouseEvent): void {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('.game-level-select');
    if (!button || button.disabled || this.isLevelChangeBlocked()) return;
    this.levelInfoDialog.close();
    this.levelSelectHandler?.(Number(button.dataset.level));
  }

  /** The melody can be heard again until the player plays the first note of an attempt. */
  private canPlayMelody(): boolean {
    if (this.progressSaving || this.progressStatus === 'failed') return false;
    if (this.playbackState === 'playing' || this.playbackState === 'finishing') return false;
    return this.playbackState === 'ready' || this.notesPlayed === 0;
  }

  /** Changing level while a result is saving or the melody is playing would lose that result. */
  private isLevelChangeBlocked(): boolean {
    return this.progressSaving || this.playbackState === 'playing' || this.playbackState === 'finishing';
  }

  private handleControlsClick(event: MouseEvent): void {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    if (this.handlePlayClick(target) || this.handleRestartClick(target)) return;
    if (target.closest('.game-retry')) this.progressRetryHandler?.();
  }

  private handlePlayClick(target: Element): boolean {
    if (!target.closest('.game-play') || !this.canPlayMelody()) return false;
    this.exercisePlayHandler?.();
    this.playHandler?.();
    return true;
  }

  private handleRestartClick(target: Element): boolean {
    if (!target.closest('.game-restart') || this.progressStatus !== 'failed') return false;
    this.restartHandler?.();
    return true;
  }

  private renderMessage(heading: string, message: string, role: 'status' | 'alert'): void {
    this.progressIndicators = null;
    this.controls.innerHTML = `
      <div class="game-empty-message" role="${role}">
        <h1 class="game-message-heading"></h1>
        <p class="game-message-copy"></p>
      </div>`;
    find(this.controls, '.game-message-heading').textContent = heading;
    find(this.controls, '.game-message-copy').textContent = message;
  }

  private updateEmptyState(): void {
    this.stageArea.classList.toggle('game-empty', this.visible && !this.hasExercise);
  }

  private updateActionState(): void {
    const playButton = this.controls.querySelector<HTMLButtonElement>('.game-play');
    const restartButton = this.controls.querySelector<HTMLButtonElement>('.game-restart');
    if (playButton) playButton.disabled = !this.canPlayMelody();
    if (restartButton) restartButton.disabled = this.progressSaving;
    const levelChangeBlocked = this.isLevelChangeBlocked();
    this.levelNavigation.setDisabled(levelChangeBlocked);
    for (const button of this.exerciseList.querySelectorAll<HTMLButtonElement>('.game-level-select')) {
      button.disabled = levelChangeBlocked;
    }
  }
}

function find<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`GamePage: missing element ${selector}`);
  return element;
}
