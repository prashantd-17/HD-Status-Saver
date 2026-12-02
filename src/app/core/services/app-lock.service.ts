import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import { PreferencesService } from './preferences.service';

/**
 * Optional local app lock.
 *
 * The only thing this app ever does is ask Android's BiometricPrompt (or the device
 * credential fallback it provides) to confirm the owner is present. No password is stored,
 * no custom biometric check is implemented, and the lock is off until the user turns it on.
 */
@Injectable({ providedIn: 'root' })
export class AppLockService {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly prefs = inject(PreferencesService);

  private readonly hardwareAvailable = signal(false);
  private readonly reason = signal<string | null>(null);
  private readonly unlocked = signal(true);
  private readonly checking = signal(false);

  readonly available = this.hardwareAvailable.asReadonly();
  readonly unavailableReason = this.reason.asReadonly();
  readonly isChecking = this.checking.asReadonly();

  /** True when the lock is armed, the device supports it and this session is still locked. */
  readonly locked = computed(
    () =>
      this.engine.isNative &&
      this.prefs.preferences().appLock &&
      this.hardwareAvailable() &&
      !this.unlocked(),
  );

  async probe(): Promise<void> {
    if (!this.engine.isNative) {
      this.hardwareAvailable.set(false);
      this.reason.set('web');
      return;
    }
    try {
      const state = await this.engine.appLockAvailable();
      this.hardwareAvailable.set(state.available);
      this.reason.set(state.reason ?? null);
    } catch {
      this.hardwareAvailable.set(false);
      this.reason.set('error');
    }
  }

  async unlock(): Promise<boolean> {
    if (!this.prefs.preferences().appLock) {
      this.unlocked.set(true);
      return true;
    }
    if (this.checking()) return false;
    this.checking.set(true);
    try {
      const ok = await this.engine.appLockAuthenticate();
      if (ok) this.unlocked.set(true);
      return ok;
    } catch {
      return false;
    } finally {
      this.checking.set(false);
    }
  }

  /** Re-arms the lock (used when the user enables it or returns after a long pause). */
  arm(): void {
    if (this.prefs.preferences().appLock && this.hardwareAvailable()) this.unlocked.set(false);
  }

  /** Turning the feature on must not instantly lock the current session out. */
  disarmForSession(): void {
    this.unlocked.set(true);
  }

  async enable(): Promise<boolean> {
    await this.probe();
    if (!this.hardwareAvailable()) return false;
    this.prefs.update({ appLock: true });
    this.disarmForSession();
    return true;
  }

  disable(): void {
    this.prefs.update({ appLock: false });
    this.disarmForSession();
  }
}
