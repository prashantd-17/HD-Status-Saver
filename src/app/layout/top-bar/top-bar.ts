import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { APP_BRAND } from '../../core/constants';
import { ThemeService } from '../../core/services/theme.service';
import { TranslationService } from '../../i18n/translation.service';
import { BrandMark } from '../../shared/ui/brand-mark/brand-mark';
import { AppIcon } from '../../shared/ui/icon/app-icon';

/**
 * Slim utility bar. On mobile it carries the wordmark (there is no sidebar); on larger
 * screens it holds only the always-available actions — theme switch and settings — so
 * the destination title is never duplicated between the bar and the page header.
 */
@Component({
  selector: 'hds-top-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AppIcon, BrandMark],
  template: `
    <header class="top-bar">
      @if (compact()) {
        <a class="top-bar__brand" routerLink="/home" [attr.aria-label]="brandName">
          <hds-brand-mark class="top-bar__mark" [size]="30" />
          <span class="top-bar__name">{{ brandName }}</span>
        </a>
      }

      <div class="top-bar__actions">
        <button
          type="button"
          class="top-bar__action"
          [attr.aria-label]="i18n.t('a11y.toggleTheme')"
          (click)="theme.toggleTheme()"
        >
          <hds-icon [name]="theme.isDark() ? 'sun' : 'moon'" [size]="19" />
        </button>
        <a
          class="top-bar__action"
          routerLink="/settings"
          [attr.aria-label]="i18n.t('a11y.openSettings')"
        >
          <hds-icon name="settings" [size]="19" />
        </a>
      </div>
    </header>
  `,
  styleUrl: './top-bar.scss',
})
export class TopBar {
  protected readonly i18n = inject(TranslationService);
  protected readonly theme = inject(ThemeService);
  protected readonly brandName = APP_BRAND;

  /** Mobile mode shows the wordmark; larger screens show actions only. */
  readonly compact = input(true);
}
