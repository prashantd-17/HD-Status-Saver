import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { StorageService } from '../core/services/storage.service';
import { ViewportService } from '../core/services/viewport.service';
import { STORAGE_KEYS } from '../core/constants';
import { TranslationService } from '../i18n/translation.service';
import { BottomNav } from './bottom-nav/bottom-nav';
import { SideNav } from './side-nav/side-nav';
import { TopBar } from './top-bar/top-bar';

/**
 * Application shell.
 *
 * Responsive strategy is driven by `ViewportService.mode()` rather than media queries
 * alone, so navigation swaps structure instead of being CSS-hidden:
 *   mobile  → sticky top bar + fixed bottom navigation
 *   tablet  → navigation rail + top bar
 *   desktop → collapsible sidebar + top bar
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, TopBar, BottomNav, SideNav],
  template: `
    <a class="u-skip-link" href="#main-content">{{ i18n.t('a11y.skipToContent') }}</a>

    <div
      class="shell"
      [attr.data-mode]="viewport.mode()"
      [attr.data-collapsed]="collapsed() && !isRail()"
    >
      @if (viewport.mode() === 'desktop') {
        <hds-side-nav mode="sidebar" [expanded]="!collapsed()" (toggleExpanded)="toggleSidebar()" />
      } @else if (viewport.mode() === 'tablet') {
        <hds-side-nav mode="rail" [expanded]="false" />
      }

      <div class="shell__body">
        <hds-top-bar [compact]="viewport.mode() === 'mobile'" />

        <main id="main-content" class="shell__main" tabindex="-1">
          <router-outlet />
        </main>
      </div>

      @if (viewport.mode() === 'mobile') {
        <hds-bottom-nav />
      }
    </div>
  `,
  styleUrl: './app-shell.scss',
})
export class AppShell {
  protected readonly i18n = inject(TranslationService);
  protected readonly viewport = inject(ViewportService);
  private readonly storage = inject(StorageService);

  protected readonly collapsed = signal(this.storage.read(STORAGE_KEYS.navCollapsed) === 'true');
  protected readonly isRail = computed(() => this.viewport.mode() === 'tablet');

  protected toggleSidebar(): void {
    this.collapsed.update((value) => !value);
    this.storage.write(STORAGE_KEYS.navCollapsed, String(this.collapsed()));
  }
}
