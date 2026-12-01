import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import type { NavItem as NavItemModel } from '../../core/navigation';
import { TranslationService } from '../../i18n/translation.service';
import { AppIcon } from '../../shared/ui/icon/app-icon';

export type NavItemVariant = 'bottom' | 'rail' | 'row';

/**
 * One destination link, shared by the bottom bar, the tablet rail and the desktop
 * sidebar so active/current styling is defined exactly once.
 */
@Component({
  selector: 'hds-nav-item',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, AppIcon],
  template: `
    <a
      class="nav-item"
      [attr.data-variant]="variant()"
      [routerLink]="item().route"
      routerLinkActive="is-active"
      #link="routerLinkActive"
      [attr.aria-current]="link.isActive ? 'page' : null"
    >
      <span class="nav-item__icon">
        <hds-icon [name]="item().icon" [size]="variant() === 'row' ? 20 : 22" />
      </span>
      <span class="nav-item__label">{{ label() }}</span>
    </a>
  `,
  styleUrl: './nav-item.scss',
})
export class NavLink {
  private readonly i18n = inject(TranslationService);

  readonly item = input.required<NavItemModel>();
  readonly variant = input<NavItemVariant>('row');

  protected readonly label = computed(() => this.i18n.t(this.item().key));
}
