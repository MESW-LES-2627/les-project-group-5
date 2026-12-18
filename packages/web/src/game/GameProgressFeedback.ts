import type { ExerciseProgressStatus } from '../api/ApiClient';
import type { NoteSequenceAttempt } from './GameProgress';
import type { GamePage } from '../pages/GamePage';

type ProgressFeedbackView = Pick<GamePage, 'setProgressCount' | 'setPlaybackState' | 'showProgressMessage'>;

export function showAttemptSaveFailure(page: ProgressFeedbackView, attempt: NoteSequenceAttempt): void {
  attempt.reset();
  page.setProgressCount(0);
  page.setPlaybackState('ready');
  page.showProgressMessage('Could not save your result. Check your connection and try the sequence again.', 'error');
}

export function showFailedAttemptMessage(page: ProgressFeedbackView, status: ExerciseProgressStatus): void {
  page.showProgressMessage(
    status === 'failed'
      ? 'All three attempts are used. Restart the exercise to try again.'
      : 'Incorrect note. The sequence has reset; start again from the first note.',
    'error',
  );
}
