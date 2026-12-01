import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { NAV_ITEMS } from '../../core/navigation';
import { TranslationService } from '../../i18n/translation.service';
import { NavLink } from '../nav-item/nav-item';

/** Mobile primary navigation (five destinations, thumb-reachable). */
@Component({
  selector: 'hds-bottom-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NavLink],
  template: `
    <nav class="bottom-nav" [attr.aria-label]="i18n.t('nav.primary')">
      <div class="bottom-nav__inner">
        @for (item of items; track item.route) {
          <hds-nav-item [item]="item" variant="bottom" />
        }
      </div>
    </nav>
  `,
  styleUrl: './bottom-nav.scss',
})
export class BottomNav {
  protected readonly i18n = inject(TranslationService);
  protected readonly items = NAV_ITEMS;
}
