import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface SegmentOption {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
}

/**
 * Segmented control for in-page filters (All / Images / Videos, theme choice…).
 * Scrolls horizontally instead of clipping when translations run long.
 */
@Component({
  selector: 'hds-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="segmented" role="tablist" [attr.aria-label]="label()">
      @for (option of options(); track option.value) {
        <button
          type="button"
          role="tab"
          class="segmented__item"
          [class.is-active]="option.value === value()"
          [attr.aria-selected]="option.value === value()"
          (click)="value.set(option.value)"
        >
          <span class="segmented__label">{{ option.label }}</span>
          @if (option.count !== undefined) {
            <span class="segmented__count">{{ option.count }}</span>
          }
        </button>
      }
    </div>
  `,
  styleUrl: './segmented.scss',
})
export class Segmented {
  readonly options = input.required<readonly SegmentOption[]>();
  readonly value = model.required<string>();
  readonly label = input<string>('');
}
