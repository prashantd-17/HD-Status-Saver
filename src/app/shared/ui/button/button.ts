import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { IconName } from '../../icons';
import { AppIcon } from '../icon/app-icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * The single button primitive. Every action in the product uses one of these variants,
 * which keeps sizing, focus, loading and disabled behaviour identical everywhere.
 */
@Component({
  selector: 'hds-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <button
      type="button"
      class="btn"
      [attr.data-variant]="variant()"
      [attr.data-size]="size()"
      [class.btn--block]="block()"
      [class.btn--icon-only]="iconOnly()"
      [disabled]="disabled() || loading()"
      [attr.aria-label]="ariaLabel() ?? null"
      [attr.aria-busy]="loading() ? 'true' : null"
      (click)="pressed.emit()"
    >
      @if (loading()) {
        <span class="btn__spinner" aria-hidden="true"></span>
      } @else if (icon(); as startIcon) {
        <hds-icon [name]="startIcon" [size]="iconSize()" />
      }
      @if (!iconOnly()) {
        <span class="btn__label"><ng-content /></span>
      }
      @if (iconEnd(); as endIcon) {
        <hds-icon [name]="endIcon" [size]="iconSize()" />
      }
    </button>
  `,
  styleUrl: './button.scss',
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('md');
  readonly icon = input<IconName | undefined>(undefined);
  readonly iconEnd = input<IconName | undefined>(undefined);
  readonly block = input(false);
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly iconOnly = input(false);
  readonly ariaLabel = input<string | undefined>(undefined);

  readonly pressed = output<void>();

  protected iconSize(): number {
    return this.size() === 'sm' ? 16 : 18;
  }
}
