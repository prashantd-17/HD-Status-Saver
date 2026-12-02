import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Labelled range control.
 *
 * One component for every adjustment in the studio so the numeric read-out, the touch
 * target and the reset behaviour are identical everywhere.
 */
@Component({
  selector: 'hds-slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="slider">
      <div class="slider__head">
        <span class="slider__label">{{ label() }}</span>
        <span class="slider__value">{{ display() }}</span>
      </div>
      <div class="slider__row">
        <input
          class="slider__input"
          type="range"
          [min]="min()"
          [max]="max()"
          [step]="step()"
          [value]="value()"
          [attr.aria-label]="label()"
          (input)="onInput($event)"
        />
        @if (resettable() && value() !== resetTo()) {
          <button class="slider__reset" type="button" (click)="reset.emit()" [attr.aria-label]="resetLabel()">
            {{ resetLabel() }}
          </button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .slider__head {
        display: flex; justify-content: space-between; gap: var(--sp-2);
        font-size: var(--fs-xs); font-weight: var(--fw-semibold);
        color: var(--c-text-secondary); margin-block-end: 4px;
      }
      .slider__value { color: var(--c-text-strong); font-variant-numeric: tabular-nums; }
      .slider__row { display: flex; align-items: center; gap: var(--sp-2); }
      .slider__input {
        flex: 1 1 auto; min-block-size: 32px; accent-color: var(--c-primary);
      }
      .slider__reset {
        border: 0; background: none; color: var(--c-primary);
        font-size: var(--fs-xs); font-weight: var(--fw-semibold);
        min-block-size: 32px; padding-inline: 6px;
      }
    `,
  ],
})
export class Slider {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly min = input(-100);
  readonly max = input(100);
  readonly step = input(1);
  readonly suffix = input('');
  readonly resetLabel = input('Reset');
  readonly resettable = input(false);
  readonly resetTo = input(0);

  readonly valueChange = output<number>();
  readonly reset = output<void>();

  protected readonly display = computed(() => `${Math.round(this.value() * 100) / 100}${this.suffix()}`);

  protected onInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.valueChange.emit(Number(target.value));
  }
}
