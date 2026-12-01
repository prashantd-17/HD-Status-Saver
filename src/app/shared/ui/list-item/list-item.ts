import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

export type ListItemTrailing = 'chevron' | 'none';

/**
 * Navigation / tool row. Used by the Create studio, the Tools directory and Settings.
 * Rows are buttons, so the whole target is clickable and keyboard accessible.
 */
@Component({
  selector: 'hds-list-item',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <button type="button" class="row" [disabled]="disabled()" (click)="pressed.emit()">
      @if (icon(); as rowIcon) {
        <span class="row__icon"><hds-icon [name]="rowIcon" [size]="19" /></span>
      }
      <span class="row__text">
        <span class="row__title">{{ title() }}</span>
        @if (description()) {
          <span class="row__desc">{{ description() }}</span>
        }
      </span>
      <span class="row__trailing">
        @if (badge()) {
          <span class="row__badge" [class.row__badge--accent]="badgeTone() === 'accent'">
            {{ badge() }}
          </span>
        }
        @if (trailing() === 'chevron') {
          <hds-icon class="row__chevron u-mirror" name="chevronRight" [size]="16" />
        }
      </span>
    </button>
  `,
  styleUrl: './list-item.scss',
})
export class ListItem {
  readonly title = input.required<string>();
  readonly description = input<string>('');
  readonly icon = input<IconName | undefined>(undefined);
  readonly badge = input<string>('');
  readonly badgeTone = input<'neutral' | 'accent'>('neutral');
  readonly trailing = input<ListItemTrailing>('chevron');
  readonly disabled = input(false);

  readonly pressed = output<void>();
}
