import type { GamePage } from '../pages/GamePage';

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
    const rating = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    this.page.showCompletionFeedback(
      `Exercise complete! ${rating} (${stars} out of 3 stars)`,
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
