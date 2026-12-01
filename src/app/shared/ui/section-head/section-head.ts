import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Section header: title, optional supporting line and one quiet "see all" action. */
@Component({
  selector: 'hds-section-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <div class="head__text">
        <h2 class="head__title">{{ title() }}</h2>
        @if (subtitle()) {
          <p class="head__subtitle">{{ subtitle() }}</p>
        }
      </div>
      @if (actionLabel()) {
        <button type="button" class="head__action" (click)="action.emit()">
          {{ actionLabel() }}
        </button>
      }
    </div>
  `,
  styleUrl: './section-head.scss',
})
export class SectionHead {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly actionLabel = input<string>('');

  readonly action = output<void>();
}
