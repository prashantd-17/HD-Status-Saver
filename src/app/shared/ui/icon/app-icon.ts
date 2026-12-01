import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

import { ICONS, type IconName } from '../../icons';

/**
 * The only icon component in the product. Lucide icons are registered by semantic name
 * (see `shared/icons.ts`) so screens never import SVG data directly.
 */
@Component({
  selector: 'hds-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  template: `
    <span
      class="hds-icon"
      [attr.role]="label() ? 'img' : null"
      [attr.aria-label]="label() ?? null"
      [attr.aria-hidden]="label() ? null : 'true'"
    >
      <lucide-icon [img]="data()" [size]="size()" [strokeWidth]="strokeWidth()" />
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: 0 0 auto;
      line-height: 0;
    }

    .hds-icon {
      display: inline-flex;
      color: inherit;
    }
  `,
})
export class AppIcon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly strokeWidth = input(1.75);
  /** When provided the icon is announced; otherwise it is hidden from assistive tech. */
  readonly label = input<string | undefined>(undefined);

  protected readonly data = computed(() => ICONS[this.name()]);
}
