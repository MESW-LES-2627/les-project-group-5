import type { PitchClass } from '@instrument/domain';

/** Renders note indicators and highlights only notes the player has matched. */
export class GameProgressIndicators {
  constructor(private readonly list: HTMLOListElement, sequence: readonly PitchClass[]) {
    this.list.setAttribute('aria-label', `${sequence.length} notes to reproduce`);
    for (const [index, note] of sequence.entries()) {
      const step = document.createElement('li');
      const description = document.createElement('span');
      description.className = 'visually-hidden';
      description.textContent = `Note ${index + 1}: ${note}`;
      step.append(description);
      this.list.append(step);
    }
  }

  setCount(count: number): void {
    const steps = this.list.querySelectorAll('li');
    steps.forEach((step, index) => {
      step.classList.toggle('active', count > 0 && index === count - 1);
      step.classList.toggle('played', index < count - 1);
    });
  }
}
