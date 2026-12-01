import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

export type StateTone = 'neutral' | 'permission' | 'error';

/**
 * Shared empty / permission / error presentation.
 * Every one of these states gets a headline, a plain-language explanation and — where
 * the user can act — exactly one primary action.
 */
@Component({
  selector: 'hds-state-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <div class="state" [attr.data-tone]="tone()">
      <span class="state__icon">
        <hds-icon [name]="icon()" [size]="26" />
      </span>
      <h3 class="state__title">{{ title() }}</h3>
      @if (message()) {
        <p class="state__message">{{ message() }}</p>
      }
      @if (actionLabel()) {
        <button type="button" class="state__action" (click)="action.emit()">
          <hds-icon [name]="actionIcon()" [size]="17" />
          <span>{{ actionLabel() }}</span>
        </button>
      }
      <div class="state__extra"><ng-content /></div>
    </div>
  `,
  styleUrl: './state-view.scss',
})
export class StateView {
  readonly icon = input<IconName>('info');
  readonly title = input.required<string>();
  readonly message = input<string>('');
  readonly tone = input<StateTone>('neutral');
  readonly actionLabel = input<string>('');
  readonly actionIcon = input<IconName>('refresh');

  readonly action = output<void>();
}
