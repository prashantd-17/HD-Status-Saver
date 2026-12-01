import { DestroyRef, Injectable, inject, signal } from '@angular/core';

export type ViewportMode = 'mobile' | 'tablet' | 'desktop';

/**
 * Responsive shell mode, kept in a signal so navigation swaps without CSS hacks:
 *   < 768px  → bottom navigation
 *   768–1099 → navigation rail
 *   ≥ 1100   → collapsible sidebar
 */
@Injectable({ providedIn: 'root' })
export class ViewportService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly tabletQuery = window.matchMedia('(min-width: 768px)');
  private readonly desktopQuery = window.matchMedia('(min-width: 1100px)');

  readonly mode = signal<ViewportMode>(this.compute());

  constructor() {
    const update = () => this.mode.set(this.compute());
    this.tabletQuery.addEventListener('change', update);
    this.desktopQuery.addEventListener('change', update);
    this.destroyRef.onDestroy(() => {
      this.tabletQuery.removeEventListener('change', update);
      this.desktopQuery.removeEventListener('change', update);
    });
  }

  private compute(): ViewportMode {
    if (this.desktopQuery.matches) return 'desktop';
    if (this.tabletQuery.matches) return 'tablet';
    return 'mobile';
  }
}
