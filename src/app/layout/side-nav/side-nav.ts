import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { APP_BRAND, APP_BRAND_SHORT } from '../../core/constants';
import { NAV_ITEMS } from '../../core/navigation';
import { TranslationService } from '../../i18n/translation.service';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { NavLink } from '../nav-item/nav-item';

export type SideNavMode = 'rail' | 'sidebar';

/**
 * Tablet navigation rail and desktop sidebar. One component, one set of alignment
 * rules — the rail is simply the sidebar with labels collapsed away.
 */
@Component({
  selector: 'hds-side-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NavLink, AppIcon],
  template: `
    <nav
      class="side-nav"
      [attr.data-mode]="mode()"
      [class.is-collapsed]="!expanded()"
      [attr.aria-label]="i18n.t('nav.primary')"
    >
      <div class="side-nav__brand">
        <span class="side-nav__mark" aria-hidden="true">{{ brandMark }}</span>
        @if (expanded()) {
          <span class="side-nav__brandText">
            <span class="side-nav__name">{{ brandName }}</span>
            <span class="side-nav__tagline">{{ i18n.t('common.tagline') }}</span>
          </span>
        }
      </div>

      <ul class="side-nav__list">
        @for (item of items; track item.route) {
          <li>
            <hds-nav-item [item]="item" [variant]="expanded() ? 'row' : 'rail'" />
          </li>
        }
      </ul>

      <div class="side-nav__foot">
        @if (mode() === 'sidebar') {
          <button
            type="button"
            class="side-nav__collapse"
            [attr.aria-label]="expanded() ? i18n.t('a11y.collapseNav') : i18n.t('a11y.expandNav')"
            [attr.aria-expanded]="expanded()"
            (click)="toggleExpanded.emit()"
          >
            <hds-icon
              [name]="expanded() ? 'chevronLeft' : 'chevronRight'"
              [size]="16"
              [class.u-mirror]="true"
            />
            @if (expanded()) {
              <span>{{ i18n.t('a11y.collapseNav') }}</span>
            }
          </button>
        }
        @if (expanded()) {
          <p class="side-nav__note">{{ i18n.t('common.demoBuild') }}</p>
        }
      </div>
    </nav>
  `,
  styleUrl: './side-nav.scss',
})
export class SideNav {
  protected readonly i18n = inject(TranslationService);
  protected readonly items = NAV_ITEMS;
  protected readonly brandName = APP_BRAND;
  protected readonly brandMark = APP_BRAND_SHORT;

  readonly mode = input<SideNavMode>('sidebar');
  readonly expanded = input(true);

  readonly toggleExpanded = output<void>();
}
