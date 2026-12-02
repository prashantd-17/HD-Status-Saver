import { Injectable, effect, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';

import { StatusSaver } from '../native/status-saver.plugin';
import { ThemeService } from './theme.service';

/**
 * Keeps the Android status/navigation bars in step with the in-app theme.
 *
 * Why this exists: from targetSdk 35 Android enforces edge-to-edge, so the WebView paints
 * behind the system bars. Without this, the bar background stayed the stale colour from the
 * launch theme and the icons (always dark) disappeared against the dark app theme — the
 * "status bar unreadable in dark mode" defect.
 *
 * No new dependency: it rides on the first-party plugin. On the web it is inert.
 */
@Injectable({ providedIn: 'root' })
export class SystemBarsService {
  private readonly theme = inject(ThemeService);
  private readonly native = Capacitor.isNativePlatform();
  private last: boolean | null = null;

  constructor() {
    if (!this.native) return;
    effect(() => {
      const light = this.theme.resolved() === 'light';
      if (light === this.last) return;
      this.last = light;
      void this.apply(light);
    });
  }

  private async apply(light: boolean): Promise<void> {
    try {
      await StatusSaver.setSystemBars({ light });
    } catch {
      /* Older installed build without the method: the CSS inset still keeps the header clear. */
    }
  }
}
