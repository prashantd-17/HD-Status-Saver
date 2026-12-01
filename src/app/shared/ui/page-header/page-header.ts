import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AppIcon } from '../icon/app-icon';

/**
 * Page header: optional back button, title, supporting line, an actions slot and a
 * second slot for in-page controls (search, tabs) that belong with the title.
 */
@Component({
  selector: 'hds-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <header class="ph">
      <div class="ph__row">
        @if (showBack()) {
          <button type="button" class="ph__back" [attr.aria-label]="backLabel()" (click)="back.emit()">
            <hds-icon class="u-mirror" name="back" [size]="20" />
          </button>
        }
        <div class="ph__text">
          <h1 class="ph__title">{{ title() }}</h1>
          @if (subtitle()) {
            <p class="ph__subtitle">{{ subtitle() }}</p>
          }
        </div>
        <div class="ph__actions"><ng-content select="[headerActions]" /></div>
      </div>
      <div class="ph__extra"><ng-content /></div>
    </header>
  `,
  styleUrl: './page-header.scss',
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly showBack = input(false);
  readonly backLabel = input('Go back');

  readonly back = output<void>();
}
