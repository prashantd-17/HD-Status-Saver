import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

/**
 * Settings row: label + explanation on one side, a control (toggle, value, chevron)
 * projected into the trailing slot on the other. Not a button itself, so the projected
 * control keeps its own semantics.
 */
@Component({
  selector: 'hds-setting-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <div class="setting">
      @if (icon(); as rowIcon) {
        <span class="setting__icon"><hds-icon [name]="rowIcon" [size]="19" /></span>
      }
      <span class="setting__text">
        <span class="setting__title">{{ title() }}</span>
        @if (description()) {
          <span class="setting__desc">{{ description() }}</span>
        }
      </span>
      <span class="setting__trailing"><ng-content /></span>
    </div>
  `,
  styleUrl: './setting-row.scss',
})
export class SettingRow {
  readonly title = input.required<string>();
  readonly description = input<string>('');
  readonly icon = input<IconName | undefined>(undefined);
}
