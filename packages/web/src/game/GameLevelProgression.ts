import type { ExerciseProgressResult } from '../api/ApiClient';
import type { GameExercise } from './exerciseData';
import { availableLevels, firstIncompleteExerciseInLevel, isLevelUnlocked } from './GameProgress';
import type { GameLevelNavigationState } from '../pages/GameLevelNavigation';
import type { GamePage } from '../pages/GamePage';

type LevelProgressView = Pick<
  GamePage,
  | 'onLevelNavigate'
  | 'onLevelSelect'
  | 'setLevelNavigation'
  | 'showLevelCompleted'
  | 'showLevelLocked'
>;

/** Selects unlocked levels and renders their locked/completed states. */
export class GameLevelProgression {
  private exercises: readonly GameExercise[] = [];
  private levels: number[] = [];
  private selectedLevel: number | null = null;

  constructor(
    private readonly page: LevelProgressView,
    private readonly results: () => readonly ExerciseProgressResult[],
    private readonly onExerciseSelected: (exercise: GameExercise | null) => void,
  ) {
    page.onLevelNavigate((direction) => this.navigate(direction));
    page.onLevelSelect((level) => this.selectLevel(level));
  }

  setExercises(exercises: readonly GameExercise[]): void {
    this.exercises = exercises;
    this.levels = availableLevels(exercises);
  }

  clear(): void {
    this.selectedLevel = null;
    this.page.setLevelNavigation(null);
  }

  showAllCompleted(): null {
    this.onExerciseSelected(null);
    const lastLevel = this.levels[this.levels.length - 1];
    if (lastLevel !== undefined) this.showLevel(lastLevel);
    return null;
  }

  setSelectedLevel(level: number): void {
    this.selectedLevel = level;
    this.updateNavigation();
  }

  showLevel(level: number): GameExercise | null {
    this.selectedLevel = level;
    const levelIndex = this.levels.indexOf(level);
    this.updateNavigation();
    const results = this.results();

    if (!isLevelUnlocked(level, this.exercises, results)) {
      const prerequisiteLevel = this.levels[levelIndex - 1];
      if (prerequisiteLevel !== undefined) {
        this.page.showLevelLocked(
          level,
          prerequisiteLevel,
          this.exercises.filter((exercise) => exercise.level === level),
        );
      }
      return null;
    }

    const exercise = firstIncompleteExerciseInLevel(level, this.exercises, results);
    if (!exercise) {
      this.page.showLevelCompleted(
        level,
        this.exercises.filter((entry) => entry.level === level),
        results,
      );
    }
    return exercise;
  }

  /** Opens a level the player picked directly, or the level a replay just finished. */
  selectLevel(level: number): void {
    if (!this.levels.includes(level)) return;
    this.onExerciseSelected(this.showLevel(level));
  }

  private navigate(direction: -1 | 1): void {
    if (this.selectedLevel === null) return;
    const currentIndex = this.levels.indexOf(this.selectedLevel);
    const level = this.levels[currentIndex + direction];
    if (level !== undefined) this.selectLevel(level);
  }

  private updateNavigation(): void {
    if (this.selectedLevel === null || this.levels.length < 2) {
      this.page.setLevelNavigation(null);
      return;
    }

    const position = this.levels.indexOf(this.selectedLevel);
    const previousLevel = this.levels[position - 1] ?? null;
    const nextLevel = this.levels[position + 1] ?? null;
    const results = this.results();
    const state: GameLevelNavigationState = {
      level: this.selectedLevel,
      position: position + 1,
      total: this.levels.length,
      previousLevel,
      nextLevel,
      locked: !isLevelUnlocked(this.selectedLevel, this.exercises, results),
      nextLevelLocked: nextLevel !== null && !isLevelUnlocked(nextLevel, this.exercises, results),
    };
    this.page.setLevelNavigation(state);
  }
}
