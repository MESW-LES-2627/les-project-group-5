import { ScaleType } from '@instrument/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameProgressController } from './GameProgressController';
import { exerciseStars } from './GameProgress';
import type {
  ExerciseAttemptOutcome,
  ExerciseProgressResult,
  ExerciseProgressStatus,
  LoadExerciseProgressAnswer,
  SaveExerciseProgressAnswer,
} from '../api/ApiClient';
import type { GameExercise } from './exerciseData';
import type { GameLevelNavigationState } from '../pages/GameLevelNavigation';

function exercise(id: number, level: number): GameExercise {
  const scale = ScaleType.fromId('major');
  if (!scale) throw new Error('Missing major scale type in domain.');
  return { id, level, title: `Exercise ${id}`, key: 'C', scale, sequence: ['C', 'D'] };
}

class TestProgressView {
  canRespond = true;
  exercise: GameExercise | null = null;
  progress = 0;
  attempts = 0;
  bestAttempts: number | null = null;
  status: ExerciseProgressStatus | null = null;
  message = '';
  messageTone: 'info' | 'success' | 'error' = 'info';
  levelNavigation: GameLevelNavigationState | null = null;
  lockedLevel: number | null = null;
  lockedExercises: readonly GameExercise[] = [];
  completedLevel: number | null = null;
  completedExercises: readonly GameExercise[] = [];
  playbackState: 'ready' | 'playing' | 'responding' | 'finishing' = 'ready';
  completionFeedback = '';
  /** The last data sent to the "Level info" overview, or null if it was never refreshed. */
  exerciseList: {
    exercises: readonly GameExercise[];
    results: readonly ExerciseProgressResult[];
    selectedId: string | null;
  } | null = null;

  private restartHandler: (() => void) | null = null;
  private repeatLevelHandler: ((level: number) => void) | null = null;
  private levelNavigateHandler: ((direction: -1 | 1) => void) | null = null;
  private levelSelectHandler: ((level: number) => void) | null = null;

  onRestart(handler: () => void): void {
    this.restartHandler = handler;
  }

  onProgressRetry(): void {}

  onExercisePlay(): void {}

  onRepeatLevel(handler: (level: number) => void): void {
    this.repeatLevelHandler = handler;
  }

  onLevelNavigate(handler: (direction: -1 | 1) => void): void {
    this.levelNavigateHandler = handler;
  }

  onLevelSelect(handler: (level: number) => void): void {
    this.levelSelectHandler = handler;
  }

  restart(): void {
    this.restartHandler?.();
  }

  selectLevel(level: number): void {
    this.levelSelectHandler?.(level);
  }

  repeatLevel(level: number): void {
    this.repeatLevelHandler?.(level);
  }

  navigate(direction: -1 | 1): void {
    this.levelNavigateHandler?.(direction);
  }

  setLevelNavigation(state: GameLevelNavigationState | null): void {
    this.levelNavigation = state;
  }

  setExercise(exercise: GameExercise | null): void {
    this.exercise = exercise;
    if (exercise) this.canRespond = true;
  }

  setExerciseList(
    exercises: readonly GameExercise[],
    results: readonly ExerciseProgressResult[],
    selectedId: string | null,
  ): void {
    this.exerciseList = { exercises, results, selectedId };
  }

  /** Stars that "Level info" shows for one exercise, from the last overview refresh. */
  overviewStars(exerciseId: string): number {
    return exerciseStars(this.exerciseList?.results.find((result) => result.exerciseId === exerciseId));
  }

  setAttemptCount(count: number): void {
    this.attempts = count;
  }

  setBestAttemptCount(count: number | null): void {
    this.bestAttempts = count;
  }

  setProgressSaving(): void {}

  setProgressCount(count: number): void {
    this.progress = count;
  }

  setProgressStatus(status: ExerciseProgressStatus): void {
    this.status = status;
  }

  setPlaybackState(state: 'ready' | 'playing' | 'responding' | 'finishing'): void {
    this.playbackState = state;
    if (state === 'finishing') this.canRespond = false;
  }

  showLevelLocked(level: number, _prerequisiteLevel: number, exercises: readonly GameExercise[]): void {
    this.lockedLevel = level;
    this.lockedExercises = exercises;
    this.exercise = null;
  }

  showLevelCompleted(level: number, exercises: readonly GameExercise[]): void {
    this.completedLevel = level;
    this.completedExercises = exercises;
    this.exercise = null;
  }

  showLoadError(message: string): void { this.message = message; }

  showLoading(): void {}

  showProgressLoadError(message: string): void { this.message = message; }

  showProgressMessage(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
    this.message = message;
    this.messageTone = tone;
  }

  showCompletionFeedback(message: string): void { this.completionFeedback = message; }

  clearCompletionFeedback(): void { this.completionFeedback = ''; }
}

function fakeApi() {
  const results = new Map<string, ExerciseProgressResult>();
  const api = {
    async loadExerciseProgress(): Promise<LoadExerciseProgressAnswer> {
      return { kind: 'loaded', results: [...results.values()] };
    },
    async recordExerciseAttempt(
      exerciseId: string,
      outcome: ExerciseAttemptOutcome,
    ): Promise<SaveExerciseProgressAnswer> {
      const previous = results.get(exerciseId);
      const result = nextResultAfterAttempt(exerciseId, previous, outcome);
      if (!result) return { kind: 'conflict' };
      results.set(exerciseId, result);
      return { kind: 'saved', result };
    },
    async restartExercise(exerciseId: string): Promise<SaveExerciseProgressAnswer> {
      const previous = results.get(exerciseId);
      if (!previous || (previous.status !== 'failed' && previous.status !== 'completed')) {
        return { kind: 'conflict' };
      }
      const result: ExerciseProgressResult = {
        ...previous,
        status: previous.status === 'failed' ? 'in-progress' : 'completed',
        attemptsInRound: 0,
      };
      results.set(exerciseId, result);
      return { kind: 'saved', result };
    },
  };
  return { api, results };
}

function nextResultAfterAttempt(
  exerciseId: string,
  previous: ExerciseProgressResult | undefined,
  outcome: ExerciseAttemptOutcome,
): ExerciseProgressResult | null {
  if (previous?.status === 'failed' || isCompletedRoundExhausted(previous)) return null;
  const attemptsInRound = (previous?.attemptsInRound ?? 0) + 1;
  return {
    exerciseId,
    status: nextStatus(previous, outcome, attemptsInRound),
    attempts: (previous?.attempts ?? 0) + 1,
    attemptsInRound,
    bestAttempts: nextBestAttempts(previous, outcome, attemptsInRound),
  };
}

function isCompletedRoundExhausted(previous: ExerciseProgressResult | undefined): boolean {
  return previous?.status === 'completed' && previous.attemptsInRound >= 3;
}

function nextStatus(
  previous: ExerciseProgressResult | undefined,
  outcome: ExerciseAttemptOutcome,
  attemptsInRound: number,
): ExerciseProgressStatus {
  if (previous?.status === 'completed' || outcome === 'completed') return 'completed';
  return attemptsInRound === 3 ? 'failed' : 'in-progress';
}

function nextBestAttempts(
  previous: ExerciseProgressResult | undefined,
  outcome: ExerciseAttemptOutcome,
  attemptsInRound: number,
): number | null {
  if (outcome !== 'completed') return previous?.bestAttempts ?? null;
  return Math.min(previous?.bestAttempts ?? attemptsInRound, attemptsInRound);
}

describe('GameProgressController', () => {
  afterEach(() => vi.useRealTimers());

  it('records three incorrect sequences as failed and permits a fresh set after restart', async () => {
    const { api, results } = fakeApi();
    const page = new TestProgressView();
    let stoppedNotes = 0;
    const controller = new GameProgressController(api, page, () => {
      stoppedNotes += 1;
    });
    controller.setExercises([exercise(1, 1)]);
    await controller.loadProgress();

    await controller.acceptNote('D');
    await controller.acceptNote('D');
    await controller.acceptNote('D');

    expect(results.get('1')).toMatchObject({ status: 'failed', attempts: 3, attemptsInRound: 3 });
    expect(stoppedNotes).toBe(1);
    expect(page.status).toBe('failed');
    expect(page.progress).toBe(0);

    page.restart();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(results.get('1')).toMatchObject({ status: 'in-progress', attempts: 3, attemptsInRound: 0 });
    expect(page.status).toBe('in-progress');
  });

  it('marks a completed sequence and advances to the next level exercise', async () => {
    vi.useFakeTimers();
    const { api, results } = fakeApi();
    const page = new TestProgressView();
    let stoppedNotes = 0;
    const controller = new GameProgressController(api, page, () => {
      stoppedNotes += 1;
    });
    controller.setExercises([exercise(2, 2), exercise(1, 1)]);
    await controller.loadProgress();

    await controller.acceptNote('C');
    await controller.acceptNote('D');

    expect(results.get('1')).toMatchObject({ status: 'completed', attempts: 1 });
    expect(stoppedNotes).toBe(0);
    expect(page.exercise?.id).toBe(1);
    expect(page.playbackState).toBe('finishing');
    expect(page.message).toBe('Exercise complete. Release the last note to continue.');
    controller.noteStopped();
    expect(page.exercise?.id).toBe(1);
    expect(page.completionFeedback).toBe('Exercise complete! ★★★ (3 out of 3 stars)');
    await vi.advanceTimersByTimeAsync(2500);
    expect(stoppedNotes).toBe(0);
    expect(page.exercise?.id).toBe(2);
    expect(page.completionFeedback).toBe('');
  });

  it('gives 2 stars when an exercise is completed on the second attempt', async () => {
    const { api } = fakeApi();
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1)]);
    await controller.loadProgress();

    await controller.acceptNote('D');
    expect(page.message).toContain('Incorrect note');
    expect(page.messageTone).toBe('error');
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    expect(page.message).toBe('Exercise complete. Release the last note to continue.');
    expect(page.messageTone).toBe('success');
    controller.noteStopped();

    expect(page.completionFeedback).toBe('Exercise complete! ★★☆ (2 out of 3 stars)');
    expect(page.overviewStars('1')).toBe(2);
  });

  it('gives 1 star when an exercise is completed on the third attempt', async () => {
    const { api } = fakeApi();
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1)]);
    await controller.loadProgress();

    await controller.acceptNote('D');
    await controller.acceptNote('D');
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    controller.noteStopped();

    expect(page.completionFeedback).toBe('Exercise complete! ★☆☆ (1 out of 3 stars)');
    expect(page.overviewStars('1')).toBe(1);
  });

  it('refreshes the Level info overview after loading progress', async () => {
    const { api, results } = fakeApi();
    results.set('1', { exerciseId: '1', status: 'completed', attempts: 2, attemptsInRound: 2, bestAttempts: 2 });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    const exercises = [exercise(1, 1), exercise(2, 1)];
    controller.setExercises(exercises);
    expect(page.exerciseList).toBeNull();

    await controller.loadProgress();

    expect(page.exerciseList?.exercises).toEqual(exercises);
    expect(page.exerciseList?.results).toEqual([results.get('1')]);
    expect(page.exerciseList?.selectedId).toBe('2');
    expect(page.overviewStars('1')).toBe(2);
  });

  it('empties the Level info overview after clearing progress', async () => {
    const { api, results } = fakeApi();
    results.set('1', { exerciseId: '1', status: 'completed', attempts: 1, attemptsInRound: 1, bestAttempts: 1 });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 1)]);
    await controller.loadProgress();
    expect(page.exerciseList?.results).toHaveLength(1);

    controller.clearProgress();

    expect(page.exerciseList).toEqual({ exercises: [], results: [], selectedId: null });
  });

  it('waits for the saved result when the player releases the final note first', async () => {
    vi.useFakeTimers();
    const { api } = fakeApi();
    const deferred: { resolve: (answer: SaveExerciseProgressAnswer) => void } = {
      resolve: () => {
        throw new Error('The save response is not available yet.');
      },
    };
    api.recordExerciseAttempt = async () => new Promise((resolve) => {
      deferred.resolve = resolve;
    });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 1)]);
    await controller.loadProgress();

    await controller.acceptNote('C');
    const save = controller.acceptNote('D');
    controller.noteStopped();
    expect(page.exercise?.id).toBe(1);

    deferred.resolve({
      kind: 'saved',
      result: {
        exerciseId: '1',
        status: 'completed',
        attempts: 1,
        attemptsInRound: 1,
        bestAttempts: 1,
      },
    });
    await save;

    expect(page.completionFeedback).toBe('Exercise complete! ★★★ (3 out of 3 stars)');
    expect(page.exercise?.id).toBe(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(page.exercise?.id).toBe(2);
  });

  it('shows the next level as locked until all exercises in the current level are complete', async () => {
    vi.useFakeTimers();
    const { api, results } = fakeApi();
    results.set('1', {
      exerciseId: '1',
      status: 'completed',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: 1,
    });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 1), exercise(3, 2), exercise(4, 2)]);
    await controller.loadProgress();

    expect(page.exercise?.id).toBe(2);
    expect(page.levelNavigation?.nextLevelLocked).toBe(true);
    page.navigate(1);
    expect(page.lockedLevel).toBe(2);
    expect(page.lockedExercises.map(({ id }) => id)).toEqual([3, 4]);

    page.navigate(-1);
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    controller.noteStopped();
    await vi.advanceTimersByTimeAsync(2500);

    expect(page.exercise?.id).toBe(3);
    expect(page.levelNavigation?.level).toBe(2);
    expect(page.levelNavigation?.locked).toBe(false);
  });

  it('counts completed-level replays and keeps the best successful attempt count', async () => {
    vi.useFakeTimers();
    const { api, results } = fakeApi();
    results.set('1', {
      exerciseId: '1',
      status: 'completed',
      attempts: 2,
      attemptsInRound: 2,
      bestAttempts: 2,
    });
    results.set('2', {
      exerciseId: '2',
      status: 'completed',
      attempts: 3,
      attemptsInRound: 3,
      bestAttempts: 1,
    });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 1), exercise(3, 2)]);
    await controller.loadProgress();

    expect(page.exercise?.id).toBe(3);
    page.navigate(-1);
    expect(page.completedLevel).toBe(1);
    expect(page.completedExercises.map(({ id }) => id)).toEqual([1, 2]);
    page.repeatLevel(1);
    await Promise.resolve();
    expect(page.exercise?.id).toBe(1);
    expect(page.status).toBe('completed');
    expect(page.message).toContain('Best result updates');
    expect(page.attempts).toBe(0);
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    controller.noteStopped();
    await vi.advanceTimersByTimeAsync(2500);
    expect(page.exercise?.id).toBe(2);
    expect(results.get('1')).toMatchObject({
      status: 'completed',
      attempts: 3,
      attemptsInRound: 1,
      bestAttempts: 1,
    });
    await controller.acceptNote('D');
    expect(page.attempts).toBe(1);
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    controller.noteStopped();
    await vi.advanceTimersByTimeAsync(2500);

    expect(results.get('2')).toMatchObject({
      status: 'completed',
      attempts: 5,
      attemptsInRound: 2,
      bestAttempts: 1,
    });
    expect(page.exercise).toBeNull();
    expect(page.completedLevel).toBe(1);
  });

  it('limits a completed-level replay to three attempts without revoking completion', async () => {
    const { api, results } = fakeApi();
    results.set('1', {
      exerciseId: '1',
      status: 'completed',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: 1,
    });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1)]);
    await controller.loadProgress();

    page.repeatLevel(1);
    await Promise.resolve();
    await controller.acceptNote('D');
    await controller.acceptNote('D');
    await controller.acceptNote('D');

    expect(results.get('1')).toMatchObject({
      status: 'completed',
      attempts: 4,
      attemptsInRound: 3,
      bestAttempts: 1,
    });
    expect(page.status).toBe('failed');
    expect(page.attempts).toBe(3);

    page.restart();
    await Promise.resolve();
    expect(results.get('1')).toMatchObject({
      status: 'completed',
      attemptsInRound: 0,
      bestAttempts: 1,
    });
    expect(page.status).toBe('completed');
    expect(page.attempts).toBe(0);
  });

  it('shows the last completed level when all exercises are already complete', async () => {
    const { api, results } = fakeApi();
    results.set('1', {
      exerciseId: '1',
      status: 'completed',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: 1,
    });
    results.set('2', {
      exerciseId: '2',
      status: 'completed',
      attempts: 1,
      attemptsInRound: 1,
      bestAttempts: 1,
    });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 2)]);
    await controller.loadProgress();

    expect(page.exercise).toBeNull();
    expect(page.completedLevel).toBe(2);
    page.repeatLevel(2);
    expect(page.exercise?.id).toBe(2);
  });

  it('lets the player pick an earlier level and stays on it after replaying it', async () => {
    vi.useFakeTimers();
    const { api, results } = fakeApi();
    for (const id of ['1', '2']) {
      results.set(id, { exerciseId: id, status: 'completed', attempts: 1, attemptsInRound: 1, bestAttempts: 1 });
    }
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 2)]);
    await controller.loadProgress();
    expect(page.completedLevel).toBe(2);

    page.selectLevel(1);
    expect(page.completedLevel).toBe(1);
    expect(page.levelNavigation?.level).toBe(1);

    page.repeatLevel(1);
    await Promise.resolve();
    expect(page.exercise?.id).toBe(1);
    page.completedLevel = null;
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    controller.noteStopped();
    await vi.advanceTimersByTimeAsync(2500);

    // The replayed level is shown again, so "Repeat level" repeats Level 1, not the last level.
    expect(page.exercise).toBeNull();
    expect(page.completedLevel).toBe(1);
    expect(page.levelNavigation?.level).toBe(1);
  });

  it('rates a replayed exercise by its best result, like Level info', async () => {
    vi.useFakeTimers();
    const { api, results } = fakeApi();
    results.set('1', { exerciseId: '1', status: 'completed', attempts: 1, attemptsInRound: 1, bestAttempts: 1 });
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1)]);
    await controller.loadProgress();

    page.repeatLevel(1);
    await Promise.resolve();
    await controller.acceptNote('D');
    await controller.acceptNote('D');
    await controller.acceptNote('C');
    await controller.acceptNote('D');
    controller.noteStopped();

    // Finished on the third attempt this round, but the best result is still one attempt.
    expect(results.get('1')).toMatchObject({ attemptsInRound: 3, bestAttempts: 1 });
    expect(page.completionFeedback).toBe('Exercise complete! ★★★ (3 out of 3 stars)');
  });

  it('ignores a level that does not exist', async () => {
    const { api } = fakeApi();
    const page = new TestProgressView();
    const controller = new GameProgressController(api, page, () => {});
    controller.setExercises([exercise(1, 1), exercise(2, 2)]);
    await controller.loadProgress();

    page.selectLevel(9);
    expect(page.exercise?.id).toBe(1);
  });
});
