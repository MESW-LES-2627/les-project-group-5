/** What kind of message the banner shows; it picks the banner's color and icon. */
export type FeedbackTone = 'info' | 'success' | 'error';

const ICONS: Record<FeedbackTone, string> = {
  info: 'i',
  success: '✓',
  error: '!',
};

/**
 * A banner for game feedback ("Incorrect note…", "Exercise complete…") shown above the
 * exercise controls, so messages stand out instead of hiding among the attempt counters.
 */
export class GameFeedbackBanner {
  readonly element: HTMLElement;
  private readonly icon: HTMLElement;
  private readonly text: HTMLElement;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'game-feedback';
    this.element.hidden = true;
    this.element.setAttribute('role', 'status');
    this.element.setAttribute('aria-live', 'polite');

    this.icon = document.createElement('span');
    this.icon.className = 'game-feedback-icon';
    this.icon.setAttribute('aria-hidden', 'true');
    this.text = document.createElement('span');
    this.text.className = 'game-feedback-text';
    this.element.append(this.icon, this.text);
  }

  /** Shows the message; an empty message hides the banner. */
  show(message: string, tone: FeedbackTone): void {
    this.element.hidden = message === '';
    this.element.dataset.tone = tone;
    this.icon.textContent = ICONS[tone];
    this.text.textContent = message;
  }

  clear(): void {
    this.show('', 'info');
  }
}
