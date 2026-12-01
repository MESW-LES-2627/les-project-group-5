export class GameCompletionFeedback {
  private readonly element: HTMLElement;

  constructor(stage: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'game-completion-feedback';
    this.element.hidden = true;
    this.element.setAttribute('role', 'status');
    this.element.setAttribute('aria-live', 'polite');
    stage.append(this.element);
  }

  show(message: string): void {
    this.element.textContent = message;
    this.element.hidden = false;
  }

  clear(): void {
    this.element.textContent = '';
    this.element.hidden = true;
  }
}
