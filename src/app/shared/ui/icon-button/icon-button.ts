import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

export type IconButtonVariant = 'ghost' | 'surface' | 'overlay' | 'inverse';

/**
 * Square, 44–48px icon action. `overlay` is the translucent treatment used on top of
 * media; `inverse` sits on the brand hero surface.
 */
@Component({
  selector: 'hds-icon-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <button
      type="button"
      class="icon-btn"
      [attr.data-variant]="variant()"
      [attr.data-size]="size()"
      [class.icon-btn--active]="active()"
      [disabled]="disabled()"
      [attr.aria-label]="label()"
      [attr.aria-pressed]="pressedState() ? 'true' : null"
      (click)="pressed.emit()"
    >
      <hds-icon [name]="icon()" [size]="iconSize()" [strokeWidth]="active() ? 2.1 : 1.75" />
      @if (badge()) {
        <span class="icon-btn__badge" aria-hidden="true">{{ badge() }}</span>
      }
    </button>
  `,
  styleUrl: './icon-button.scss',
})
export class IconButton {
  readonly icon = input.required<IconName>();
  /** Accessible name — required, icon-only buttons must always be labelled. */
  readonly label = input.required<string>();
  readonly variant = input<IconButtonVariant>('ghost');
  readonly size = input<'sm' | 'md'>('md');
  readonly active = input(false);
  readonly disabled = input(false);
  readonly badge = input<string | number | null>(null);
  readonly pressedState = input(false);

  readonly pressed = output<void>();

  protected iconSize(): number {
    const base = this.size() === 'sm' ? 18 : 20;
    return base;
  }
}
