import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import type { NotificationState } from '../native/status-saver.types';
import { PreferencesService } from './preferences.service';

const UNSUPPORTED: NotificationState = {
  supported: false,
  permissionRequired: false,
  granted: false,
};

/**
 * Download/export notifications.
 *
 * Android posts them from native code; this service owns the preference, asks for the
 * Android 13+ runtime permission only when the user turns notifications on, and tells the
 * native layer whether it may post at all. The web build has no notifications and says so.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly prefs = inject(PreferencesService);

  private readonly state = signal<NotificationState>(UNSUPPORTED);

  readonly permission = this.state.asReadonly();
  readonly supported = computed(() => this.state().supported && this.engine.isNative);
  readonly granted = computed(() => this.state().granted);
  readonly enabled = computed(
    () => this.supported() && this.granted() && this.prefs.preferences().notifications,
  );

  async refresh(): Promise<void> {
    if (!this.engine.isNative) {
      this.state.set(UNSUPPORTED);
      return;
    }
    try {
      this.state.set(await this.engine.notificationState());
    } catch {
      this.state.set(UNSUPPORTED);
    }
  }

  /** Requests the OS permission (Android 13+). Always returns the resulting state. */
  async requestPermission(): Promise<NotificationState> {
    if (!this.engine.isNative) return UNSUPPORTED;
    try {
      const next = await this.engine.requestNotificationPermission();
      this.state.set(next);
      await this.syncPreference();
      return next;
    } catch {
      return this.state();
    }
  }

  /** Pushes the current preference down to native so it stops/starts posting. */
  async syncPreference(): Promise<void> {
    if (!this.engine.isNative) return;
    const allowed = this.prefs.preferences().notifications && this.state().granted;
    try {
      await this.engine.setNotificationsEnabled(allowed);
    } catch {
      /* notifications are a convenience; a failure must not surface as an error */
    }
  }
}
