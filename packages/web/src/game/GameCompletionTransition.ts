import type { GamePage } from '../pages/GamePage';
import { MAX_STARS } from './GameProgress';

const FEEDBACK_DURATION_MS = 2500;
type CompletionView = Pick<GamePage, 'showCompletionFeedback' | 'clearCompletionFeedback'>;

/** Shows completion feedback before allowing the exercise progression to continue. */
export class GameCompletionTransition {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly page: CompletionView,
    private readonly onComplete: () => void,
  ) {}

  start(stars: number): void {
    this.cancel();
    const rating = '★'.repeat(stars) + '☆'.repeat(MAX_STARS - stars);
    this.page.showCompletionFeedback(
      `Exercise complete! ${rating} (${stars} out of ${MAX_STARS} stars)`,
    );
    this.timer = setTimeout(() => {
      this.timer = null;
      this.page.clearCompletionFeedback();
      this.onComplete();
    }, FEEDBACK_DURATION_MS);
  }

  cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.page.clearCompletionFeedback();
  }
}
