import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';

import { AdBanner } from '../shared/ui/ad-banner/ad-banner';
import type { AdPlacement } from '../core/ads/ad-config';

import { StorageService } from '../core/services/storage.service';
import { SystemBarsService } from '../core/services/system-bars.service';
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
  imports: [RouterOutlet, TopBar, BottomNav, SideNav, AdBanner],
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

        <!-- Banner host. Renders nothing unless a placement is enabled and configured. -->
        <hds-ad-banner [placement]="adPlacement()" />
      </div>

      @if (viewport.mode() === 'mobile') {
        <hds-bottom-nav />
      }
    </div>
  `,
  styleUrl: './app-shell.scss',
})
export class AppShell {
  /**
   * Keyboard modality, for the skip link only.
   *
   * `:focus-visible` is not a reliable signal here: Android's WebView focuses the first
   * focusable element on load, so the skip link matched it and stayed pinned to the top of
   * every screen. A real Tab press is unambiguous, and any pointer input clears it again.
   */
  @HostListener('window:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      document.documentElement.classList.add('is-keyboard');
    }
  }

  @HostListener('window:pointerdown')
  @HostListener('window:touchstart')
  protected onPointer(): void {
    document.documentElement.classList.remove('is-keyboard');
  }

  protected readonly i18n = inject(TranslationService);
  private readonly router = inject(Router);
  protected readonly viewport = inject(ViewportService);
  /** Constructed for its side effect: system bar appearance follows the theme. */
  private readonly systemBars = inject(SystemBarsService);
  private readonly storage = inject(StorageService);

  protected readonly collapsed = signal(this.storage.read(STORAGE_KEYS.navCollapsed) === 'true');

  /** Exactly four ad-eligible destinations; every other route resolves to null. */
  private readonly placement = signal<AdPlacement | null>(null);
  protected readonly adPlacement = this.placement.asReadonly();

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        const path = event.urlAfterRedirects.split('?')[0];
        const match = path.match(/^\/(home|statuses|library|tools)(\/|$)/);
        this.placement.set((match?.[1] as AdPlacement | undefined) ?? null);
      });

    if (this.storage.read(STORAGE_KEYS.onboarding) !== 'done' && this.router.url === '/home') {
      void this.router.navigate(['/onboarding'], { replaceUrl: true });
    }
  }
  protected readonly isRail = computed(() => this.viewport.mode() === 'tablet');

  protected toggleSidebar(): void {
    this.collapsed.update((value) => !value);
    this.storage.write(STORAGE_KEYS.navCollapsed, String(this.collapsed()));
  }
}
