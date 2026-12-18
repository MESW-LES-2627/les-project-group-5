import type { ExerciseProgressResult } from '../api/ApiClient';
import type { GameExercise } from '../game/exerciseData';
import { exerciseStars, formatAttempts, formatStars, MAX_STARS } from '../game/GameProgress';

export interface GameLevelNavigationState {
  level: number;
  position: number;
  total: number;
  previousLevel: number | null;
  nextLevel: number | null;
  locked: boolean;
  nextLevelLocked: boolean;
}

/** One exercise row in a level notice. */
interface NoticeRow {
  name: string;
  details: string;
}

/** A button shown under a level notice, such as "Repeat level". */
interface NoticeAction {
  label: string;
  className: string;
  onClick: () => void;
}

/** Renders level arrows and the locked/completed level notices on the instrument stage. */
export class GameLevelNavigation {
  private readonly navigation: HTMLElement;
  private readonly notice: HTMLElement;
  private visible = false;
  private navigationDisabled = false;
  private state: GameLevelNavigationState | null = null;
  private navigateHandler: ((direction: -1 | 1) => void) | null = null;
  private repeatHandler: ((level: number) => void) | null = null;
  private chooseLevelHandler: (() => void) | null = null;

  constructor(stage: HTMLElement) {
    this.navigation = document.createElement('nav');
    this.navigation.className = 'game-level-navigation';
    this.navigation.hidden = true;
    this.navigation.setAttribute('aria-label', 'Exercise levels');

    this.notice = document.createElement('section');
    this.notice.className = 'game-empty-message game-level-state';
    this.notice.hidden = true;

    stage.append(this.notice, this.navigation);
    this.navigation.addEventListener('click', (event) => this.handleNavigationClick(event));
  }

  onNavigate(handler: (direction: -1 | 1) => void): void {
    this.navigateHandler = handler;
  }

  onRepeat(handler: (level: number) => void): void {
    this.repeatHandler = handler;
  }

  /** Runs when the player asks to pick another level from the completed-level notice. */
  onChooseLevel(handler: () => void): void {
    this.chooseLevelHandler = handler;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.updateVisibility();
  }

  setDisabled(disabled: boolean): void {
    this.navigationDisabled = disabled;
    this.setArrowDisabled('.game-level-previous', this.state?.previousLevel === null);
    this.setArrowDisabled('.game-level-next', this.state?.nextLevel === null);
  }

  setState(state: GameLevelNavigationState | null): void {
    this.state = state;
    this.navigation.replaceChildren();
    this.updateVisibility();
    if (!state || state.total < 2) return;

    this.navigation.setAttribute(
      'aria-label',
      state.locked
        ? `Exercise levels; level ${state.level} is locked`
        : `Exercise levels; level ${state.position} of ${state.total}`,
    );
    const previous = this.createArrow(
      'game-level-previous',
      '‹',
      this.navigationDisabled || state.previousLevel === null,
    );
    previous.setAttribute(
      'aria-label',
      state.previousLevel === null ? 'No previous level' : `Go to level ${state.previousLevel}`,
    );
    const next = this.createArrow(
      'game-level-next',
      '›',
      this.navigationDisabled || state.nextLevel === null,
    );
    next.setAttribute(
      'aria-label',
      state.nextLevel === null
        ? 'No next level'
        : state.nextLevelLocked
          ? `View locked level ${state.nextLevel}`
          : `Go to level ${state.nextLevel}`,
    );
    if (state.nextLevelLocked) next.dataset.locked = 'true';
    this.navigation.append(previous, next);
  }

  showLocked(level: number, prerequisiteLevel: number, exercises: readonly GameExercise[]): void {
    this.showNotice(
      `Level ${String(level).padStart(2, '0')} locked`,
      `Complete every exercise in Level ${String(prerequisiteLevel).padStart(2, '0')} to unlock this level.`,
      exercises.map((exercise) => ({ name: exercise.title, details: `Locked - ${exercise.sequence.length} notes` })),
    );
  }

  /** Shows the level summary: each exercise's best result, plus total attempts and stars. */
  showCompleted(
    level: number,
    exercises: readonly GameExercise[],
    results: readonly ExerciseProgressResult[],
  ): void {
    const resultsById = new Map(results.map((result) => [result.exerciseId, result]));
    const levelResults = exercises.map((exercise) => resultsById.get(String(exercise.id)));
    const totalAttempts = levelResults.reduce((total, result) => total + (result?.attempts ?? 0), 0);
    const stars = levelResults.reduce((total, result) => total + exerciseStars(result), 0);
    const exerciseCount = `${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}`;
    const starCount = `${stars} of ${MAX_STARS * exercises.length} stars`;

    this.showNotice(
      `Level ${String(level).padStart(2, '0')} complete`,
      `You finished ${exerciseCount} in ${formatAttempts(totalAttempts)} in total and earned ${starCount}.`,
      exercises.map((exercise, index) => ({ name: exercise.title, details: bestResultText(levelResults[index]) })),
      [
        { label: 'Repeat level', className: 'game-repeat-level', onClick: () => this.repeatHandler?.(level) },
        { label: 'Choose level', className: 'game-choose-level', onClick: () => this.chooseLevelHandler?.() },
      ],
    );
  }

  clearNotice(): void {
    this.notice.replaceChildren();
    this.updateVisibility();
  }

  private createArrow(className: string, arrow: string, disabled: boolean): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `game-level-arrow ${className}`;
    button.disabled = disabled;
    button.textContent = arrow;
    return button;
  }

  private handleNavigationClick(event: MouseEvent): void {
    if (!(event.target instanceof Element) || !this.state) return;
    const target = event.target;
    if (target.closest('.game-level-previous') && this.state.previousLevel !== null) {
      this.navigateHandler?.(-1);
    } else if (target.closest('.game-level-next') && this.state.nextLevel !== null) {
      this.navigateHandler?.(1);
    }
  }

  private showNotice(
    heading: string,
    message: string,
    rows: readonly NoticeRow[],
    actions: readonly NoticeAction[] = [],
  ): void {
    this.notice.replaceChildren();
    this.notice.setAttribute('role', 'status');
    const title = document.createElement('h1');
    title.textContent = heading;
    const copy = document.createElement('p');
    copy.textContent = message;
    const list = document.createElement('ul');
    list.className = 'game-level-exercises';
    for (const row of rows) {
      const item = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = row.name;
      const details = document.createElement('span');
      details.textContent = row.details;
      item.append(name, details);
      list.append(item);
    }
    this.notice.append(title, copy, list);
    if (actions.length > 0) {
      const buttons = document.createElement('div');
      buttons.className = 'game-level-actions';
      for (const action of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `game-retry ${action.className}`;
        button.textContent = action.label;
        button.addEventListener('click', action.onClick);
        buttons.append(button);
      }
      this.notice.append(buttons);
    }
    this.updateVisibility();
  }

  private setArrowDisabled(selector: string, unavailable: boolean): void {
    const button = this.navigation.querySelector<HTMLButtonElement>(selector);
    if (button) button.disabled = this.navigationDisabled || unavailable;
  }

  private updateVisibility(): void {
    this.navigation.hidden = !this.visible || this.state === null || this.state.total < 2;
    this.notice.hidden = !this.visible || this.notice.childElementCount === 0;
  }
}

/** "Best: 1 attempt · ★★★" for a completed exercise. */
function bestResultText(result: ExerciseProgressResult | undefined): string {
  if (!result || result.bestAttempts === null) return 'Completed';
  return `Best: ${formatAttempts(result.bestAttempts)} · ${formatStars(exerciseStars(result))}`;
}
