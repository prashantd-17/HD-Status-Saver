import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Filter chip used by the tools directory and collection rows. */
@Component({
  selector: 'hds-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="chip"
      [class.is-active]="active()"
      [attr.aria-pressed]="active()"
      (click)="pressed.emit()"
    >
      {{ label() }}
      @if (count() !== undefined) {
        <span class="chip__count">{{ count() }}</span>
      }
    </button>
  `,
  styleUrl: './chip.scss',
})
export class Chip {
  readonly label = input.required<string>();
  readonly active = input(false);
  readonly count = input<number | undefined>(undefined);

  readonly pressed = output<void>();
}
