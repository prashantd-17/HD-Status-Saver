import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

/**
 * Contextual action bar shown while items are selected.
 * Fixed above the bottom navigation on phones, floating bottom-centre on desktop.
 */
@Component({
  selector: 'hds-selection-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <div class="bar" role="region" [attr.aria-label]="label()">
      <div class="bar__inner">
        <button
          type="button"
          class="bar__icon"
          [attr.aria-label]="dismissLabel()"
          (click)="dismiss.emit()"
        >
          <hds-icon name="close" [size]="18" />
        </button>
        <span class="bar__count">{{ label() }}</span>
        @if (secondaryLabel()) {
          <button type="button" class="bar__text" (click)="secondary.emit()">
            {{ secondaryLabel() }}
          </button>
        }
        @if (extraIcon(); as extraIcon) {
          <button
            type="button"
            class="bar__extra"
            [attr.aria-label]="extraLabel()"
            [attr.title]="extraLabel()"
            (click)="extra.emit()"
          >
            <hds-icon [name]="extraIcon" [size]="18" />
          </button>
        }
        @if (primaryLabel()) {
          <button
            type="button"
            class="bar__primary"
            [disabled]="primaryLoading()"
            (click)="primary.emit()"
          >
            <hds-icon [name]="primaryLoading() ? 'loading' : primaryIcon()" [size]="17" />
            <span>{{ primaryLabel() }}</span>
          </button>
        }
      </div>
    </div>
  `,
  styleUrl: './selection-bar.scss',
})
export class SelectionBar {
  readonly label = input.required<string>();
  readonly dismissLabel = input.required<string>();
  readonly secondaryLabel = input('');
  readonly primaryLabel = input('');
  readonly primaryIcon = input<IconName>('download');
  readonly primaryLoading = input(false);
  readonly extraIcon = input<IconName | undefined>(undefined);
  readonly extraLabel = input('');

  readonly dismiss = output<void>();
  readonly secondary = output<void>();
  readonly primary = output<void>();
  readonly extra = output<void>();
}
