import type { PitchClass } from '@instrument/domain';
import type {
  ApiClient,
  ExerciseAttemptOutcome,
  ExerciseProgressResult,
} from '../api/ApiClient';
import type { GameExercise } from './exerciseData';
import { GameCompletionTransition } from './GameCompletionTransition';
import { GameLevelReplay } from './GameLevelReplay';
import { showAttemptSaveFailure, showFailedAttemptMessage } from './GameProgressFeedback';
import { exerciseStars, firstIncompleteExercise, NoteSequenceAttempt } from './GameProgress';
import { GameLevelProgression } from './GameLevelProgression';
import type { GamePage } from '../pages/GamePage';

type ProgressApi = Pick<ApiClient, 'loadExerciseProgress' | 'recordExerciseAttempt' | 'restartExercise'>;
type ProgressView = Pick<
  GamePage,
  | 'canRespond'
  | 'onRestart'
  | 'onExercisePlay'
  | 'onProgressRetry'
  | 'onRepeatLevel'
  | 'onLevelNavigate'
  | 'onLevelSelect'
  | 'setExercise'
  | 'setExerciseList'
  | 'setLevelNavigation'
  | 'setAttemptCount'
  | 'setBestAttemptCount'
  | 'setProgressSaving'
  | 'setProgressCount'
  | 'setProgressStatus'
  | 'setPlaybackState'
  | 'showCompletionFeedback'
  | 'clearCompletionFeedback'
  | 'showLevelCompleted'
  | 'showLevelLocked'
  | 'showLoadError'
  | 'showLoading'
  | 'showProgressLoadError'
  | 'showProgressMessage'
>;

/** Coordinates note matching, persisted attempts, and selection of the next exercise. */
export class GameProgressController {
  private exercises: readonly GameExercise[] | null = null;
  private readonly results = new Map<string, ExerciseProgressResult>();
  private readonly levelProgression: GameLevelProgression;
  private readonly levelReplay = new GameLevelReplay();
  private readonly completionTransition: GameCompletionTransition;
  private currentExercise: GameExercise | null = null;
  private sequenceAttempt = new NoteSequenceAttempt([]);
  private pendingCompletion: { noteStopped: boolean; saved: boolean; stars: number } | null = null;
  private progressIsLoaded = false;
  private progressSaving = false;
  private loadToken = 0;
  private sessionToken = 0;

  constructor(
    private readonly api: ProgressApi,
    private readonly page: ProgressView,
    private readonly stopCurrentNote: () => void,
  ) {
    this.levelProgression = new GameLevelProgression(
      page,
      () => [...this.results.values()],
      (exercise) => {
        this.levelReplay.cancel();
        this.currentExercise = exercise;
        if (exercise) this.showExercise(exercise);
        else this.refreshExerciseList();
      },
    );
    this.completionTransition = new GameCompletionTransition(
      page,
      () => {
        void this.advanceAfterCompletion();
      },
    );
    page.onRestart(() => void this.restartExercise());
    page.onExercisePlay(() => this.startExerciseAttempt());
    page.onProgressRetry(() => void this.loadProgress());
    page.onRepeatLevel((level) => this.repeatLevel(level));
  }

  setExercises(exercises: readonly GameExercise[]): void {
    this.exercises = exercises;
    this.levelProgression.setExercises(exercises);
    if (this.progressIsLoaded) this.showNextExercise();
  }

  showExerciseLoadError(message: string): void {
    this.clearCompletionTransition();
    this.exercises = null;
    this.currentExercise = null;
    this.levelReplay.cancel();
    this.levelProgression.clear();
    this.page.showLoadError(message);
    this.refreshExerciseList();
  }

  async loadProgress(): Promise<boolean> {
    const token = ++this.loadToken;
    const session = this.sessionToken;
    const answer = await this.api.loadExerciseProgress();
    if (token !== this.loadToken || session !== this.sessionToken) return false;
    if (answer.kind === 'failed') {
      this.clearCompletionTransition();
      this.progressIsLoaded = false;
      this.refreshExerciseList();
      this.currentExercise = null;
      this.levelProgression.clear();
      this.page.showProgressLoadError('Check your connection, then try again.');
      return false;
    }

    this.results.clear();
    for (const result of answer.results) this.results.set(result.exerciseId, result);
    this.progressIsLoaded = true;
    this.showNextExercise();
    return true;
  }

  clearProgress(): void {
    this.clearCompletionTransition();
    this.sessionToken += 1;
    this.loadToken += 1;
    this.progressIsLoaded = false;
    this.progressSaving = false;
    this.page.setProgressSaving(false);
    this.results.clear();
    this.currentExercise = null;
    this.levelReplay.cancel();
    this.pendingCompletion = null;
    this.levelProgression.clear();
    this.page.setExercise(null);
    this.refreshExerciseList();
  }

  noteStopped(): void {
    if (!this.pendingCompletion) return;
    this.pendingCompletion.noteStopped = true;
    this.finishPendingCompletion();
  }

  async acceptNote(note: PitchClass): Promise<void> {
    const exercise = this.currentExercise;
    if (!this.page.canRespond || this.progressSaving || !exercise) return;

    const result = this.sequenceAttempt.submit(note);
    this.page.setProgressCount(this.sequenceAttempt.progress);
    if (result === 'incorrect') {
      this.page.setProgressCount(0);
      await this.saveAttempt('failed');
    } else if (result === 'completed') {
      this.pendingCompletion = {
        noteStopped: false,
        saved: false,
        stars: 0,
      };
      this.page.setPlaybackState('finishing');
      await this.saveAttempt('completed');
    } else {
      this.page.showProgressMessage('');
    }
  }

  async restartExercise(): Promise<void> {
    const exercise = this.currentExercise;
    if (!exercise || this.progressSaving) return;

    const session = this.sessionToken;
    this.progressSaving = true;
    this.page.setProgressSaving(true);
    this.page.showProgressMessage('Restarting exercise…');
    const answer = await this.api.restartExercise(String(exercise.id));
    if (session !== this.sessionToken) return;
    this.progressSaving = false;
    this.page.setProgressSaving(false);

    if (answer.kind === 'conflict') {
      await this.loadProgress();
      return;
    }
    if (answer.kind === 'failed') {
      this.page.showProgressMessage('Could not restart the exercise. Check your connection and try again.', 'error');
      return;
    }

    this.results.set(answer.result.exerciseId, answer.result);
    this.sequenceAttempt.reset();
    this.page.setProgressCount(0);
    this.page.setAttemptCount(answer.result.attemptsInRound);
    this.page.setBestAttemptCount(answer.result.bestAttempts);
    this.page.setProgressStatus(answer.result.status);
    this.page.setPlaybackState('ready');
    this.page.showProgressMessage(
      this.levelReplay.isActive
        ? 'Replay restarted. Listen to the melody, then play it back.'
        : 'Exercise restarted. Listen to the melody, then play it back.',
    );
  }

  private showNextExercise(): GameExercise | null {
    if (this.exercises === null || !this.progressIsLoaded) {
      return this.showLoading();
    }
    if (this.exercises.length === 0) {
      return this.showNoExercise();
    }

    const exercise = firstIncompleteExercise(this.exercises, [...this.results.values()]);
    if (!exercise) return this.levelProgression.showAllCompleted();
    const selected = this.levelProgression.showLevel(exercise.level);
    if (selected) this.showExercise(selected);
    else this.currentExercise = null;
    return selected;
  }

  private showLoading(): null {
    this.currentExercise = null;
    this.levelProgression.clear();
    this.page.showLoading();
    return null;
  }

  private showNoExercise(): null {
    this.currentExercise = null;
    this.levelProgression.clear();
    this.page.setExercise(null);
    this.refreshExerciseList();
    return null;
  }

  private showExercise(exercise: GameExercise): void {
    this.currentExercise = exercise;
    this.sequenceAttempt = new NoteSequenceAttempt(exercise.sequence);
    const result = this.results.get(String(exercise.id));
    this.page.setExercise(exercise);
    this.refreshExerciseList();
    this.page.setAttemptCount(result?.attemptsInRound ?? 0);
    this.page.setBestAttemptCount(result?.bestAttempts ?? null);
    this.page.setProgressStatus(result?.status ?? 'in-progress');
    if (this.levelReplay.isActive) {
      this.page.showProgressMessage('Replay this exercise. Best result updates when you finish in fewer attempts.');
    }
    if (result?.status === 'failed') {
      this.page.showProgressMessage('All three attempts are used. Restart the exercise to try again.', 'error');
    }
  }

  private startExerciseAttempt(): void {
    if (!this.currentExercise || this.progressSaving || this.pendingCompletion) return;
    this.sequenceAttempt.reset();
    this.page.setProgressCount(0);
    this.page.showProgressMessage('');
  }

  private repeatLevel(level: number): void {
    if (this.progressSaving || this.pendingCompletion) return;
    const first = this.levelReplay.start(level, this.exercises ?? [], [...this.results.values()]);
    if (!first) return;

    this.levelProgression.setSelectedLevel(level);
    void this.prepareReplayExercise(first);
  }

  private async prepareReplayExercise(exercise: GameExercise): Promise<void> {
    this.currentExercise = exercise;
    this.showExercise(exercise);
    this.page.setAttemptCount(0);
    this.page.showProgressMessage('Preparing replay…');

    const session = this.sessionToken;
    this.progressSaving = true;
    this.page.setProgressSaving(true);
    const answer = await this.api.restartExercise(String(exercise.id));
    if (session !== this.sessionToken) return;
    this.progressSaving = false;
    this.page.setProgressSaving(false);

    if (answer.kind === 'conflict') {
      this.levelReplay.cancel();
      await this.refreshProgress();
      return;
    }
    if (answer.kind === 'failed') {
      this.page.setProgressStatus('failed');
      this.page.showProgressMessage('Could not start the replay. Use Restart exercise to try again.', 'error');
      return;
    }

    this.results.set(answer.result.exerciseId, answer.result);
    this.page.setAttemptCount(answer.result.attemptsInRound);
    this.page.setBestAttemptCount(answer.result.bestAttempts);
    this.page.setProgressStatus(answer.result.status);
    this.page.showProgressMessage('Replay this exercise. Best result updates when you finish in fewer attempts.');
  }

  private async saveAttempt(outcome: ExerciseAttemptOutcome): Promise<void> {
    const exercise = this.currentExercise;
    if (!exercise || this.progressSaving) return;

    const session = this.sessionToken;
    this.progressSaving = true;
    this.page.setProgressSaving(true);
    this.page.showProgressMessage('Saving your result…');
    const answer = await this.api.recordExerciseAttempt(String(exercise.id), outcome);
    if (session !== this.sessionToken) return;
    this.progressSaving = false;
    this.page.setProgressSaving(false);

    if (answer.kind === 'conflict') {
      this.handleAttemptConflict();
      await this.refreshProgress();
      return;
    }
    if (answer.kind === 'failed') {
      this.handleAttemptSaveFailure();
      return;
    }

    this.applySavedAttempt(answer.result, outcome);
  }

  private handleAttemptConflict(): void {
    this.pendingCompletion = null;
    this.stopCurrentNote();
  }

  private handleAttemptSaveFailure(): void {
    this.pendingCompletion = null;
    this.stopCurrentNote();
    showAttemptSaveFailure(this.page, this.sequenceAttempt);
  }

  private applySavedAttempt(
    result: ExerciseProgressResult,
    outcome: ExerciseAttemptOutcome,
  ): void {
    this.results.set(result.exerciseId, result);
    this.refreshExerciseList();
    this.page.setAttemptCount(result.attemptsInRound);
    this.page.setBestAttemptCount(result.bestAttempts);
    const replayFailed = outcome === 'failed'
      && this.levelReplay.isActive
      && result.attemptsInRound === 3;
    if (result.status === 'failed' || replayFailed) this.stopCurrentNote();
    this.page.setProgressStatus(replayFailed ? 'failed' : result.status);

    if (outcome === 'completed') {
      if (this.pendingCompletion) {
        this.pendingCompletion.saved = true;
        this.pendingCompletion.stars = exerciseStars(result);
        this.page.showProgressMessage('Exercise complete. Release the last note to continue.', 'success');
        this.finishPendingCompletion();
      }
    } else {
      if (replayFailed) {
        this.page.showProgressMessage('All three replay attempts are used. Restart to try again; completion is preserved.', 'error');
      } else {
        showFailedAttemptMessage(this.page, result.status);
      }
    }
  }

  private finishPendingCompletion(): void {
    const pending = this.pendingCompletion;
    if (!pending?.saved || !pending.noteStopped) return;
    this.pendingCompletion = null;
    this.completionTransition.start(pending.stars);
  }

  private async advanceAfterCompletion(): Promise<void> {
    const replayedLevel = this.levelReplay.currentLevel;
    const nextReplay = this.levelReplay.next();
    if (nextReplay) {
      await this.prepareReplayExercise(nextReplay);
      return;
    }
    // Stay on the level that was just replayed, so "Repeat level" repeats that level
    // instead of jumping to the last level.
    if (replayedLevel !== null) {
      this.levelProgression.selectLevel(replayedLevel);
      return;
    }
    this.showNextExercise();
  }

  private clearCompletionTransition(): void {
    this.completionTransition.cancel();
  }

  private async refreshProgress(): Promise<void> {
    if (await this.loadProgress() && this.currentExercise) {
      this.page.showProgressMessage('Progress was refreshed from your account.');
    }
  }

  private refreshExerciseList(): void {
    this.page.setExerciseList(
      this.progressIsLoaded ? (this.exercises ?? []) : [],
      [...this.results.values()],
      this.currentExercise ? String(this.currentExercise.id) : null,
    );
  }
}
