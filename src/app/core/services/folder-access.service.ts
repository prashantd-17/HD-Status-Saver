import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import { EngineError, isCancellation, toEngineError } from '../engine/engine-error';
import {
  EMPTY_FOLDER_ACCESS,
  type FolderAccessState,
  type FolderProbeResult,
  type NativeErrorCode,
} from '../native/status-saver.types';

export type FolderState = 'unknown' | 'checking' | 'granted' | 'required' | 'lost' | 'error';

/**
 * Authority over the status folder.
 *
 * One place decides whether the app may read status media, so every screen shows the
 * same truth: never granted, granted, or granted-then-revoked. Revocation is treated as
 * a first-class state, because Android can (and does) take the grant away.
 */
@Injectable({ providedIn: 'root' })
export class FolderAccessService {
  private readonly engine = inject(MEDIA_ENGINE);

  private readonly _access = signal<FolderAccessState>(EMPTY_FOLDER_ACCESS);
  private readonly _state = signal<FolderState>('unknown');
  private readonly _busy = signal(false);
  private readonly _error = signal<NativeErrorCode | null>(null);
  private readonly _probe = signal<FolderProbeResult | null>(null);

  readonly access = this._access.asReadonly();
  readonly state = this._state.asReadonly();
  readonly busy = this._busy.asReadonly();
  readonly errorCode = this._error.asReadonly();
  readonly probe = this._probe.asReadonly();

  readonly isNative = this.engine.isNative;
  readonly isDemo = computed(() => !this.engine.isNative);
  readonly needsAccess = computed(() => {
    const state = this._state();
    return state === 'required' || state === 'lost';
  });
  readonly whatsappInstalled = computed(() => this._probe()?.whatsappInstalled ?? null);
  readonly businessInstalled = computed(() => this._probe()?.businessInstalled ?? null);
  readonly folderLabel = computed(() => {
    const type = this._access().folderType;
    return type === 'unknown' ? null : type;
  });

  /** Boot-time check; never throws, so a lost grant cannot block the app. */
  async refresh(): Promise<void> {
    if (!this.engine.isNative) {
      this._access.set(await this.engine.folderAccess());
      this._state.set('granted');
      return;
    }
    this._busy.set(true);
    this._state.set('checking');
    try {
      const access = await this.engine.folderAccess();
      this.apply(access);
      this._state.set(access.readable ? 'granted' : access.uri ? 'lost' : 'required');
      if (access.readable) void this.loadProbe();
    } catch (error) {
      this.handleFailure(error);
    } finally {
      this._busy.set(false);
    }
  }

  /** Opens the system folder picker. Returns true only when the folder is readable. */
  async request(preferred: 'whatsapp' | 'business' = 'whatsapp'): Promise<boolean> {
    this._busy.set(true);
    this._error.set(null);
    try {
      const access = await this.engine.requestFolderAccess(preferred);
      this.apply(access);
      this._state.set(access.readable ? 'granted' : 'lost');
      if (access.readable) void this.loadProbe();
      return access.readable;
    } catch (error) {
      if (isCancellation(error)) return false;
      this.handleFailure(error);
      return false;
    } finally {
      this._busy.set(false);
    }
  }

  /** Re-validates a previously granted folder (used before every scan). */
  async verify(): Promise<FolderAccessState> {
    try {
      const access = await this.engine.verifyFolderAccess();
      this.apply(access);
      this._state.set(access.readable ? 'granted' : 'lost');
      return access;
    } catch (error) {
      const failure = toEngineError(error);
      if (failure.code === 'NO_FOLDER_SELECTED') {
        this._state.set('required');
        this._access.set(EMPTY_FOLDER_ACCESS);
      } else {
        this.handleFailure(error);
      }
      return this._access();
    }
  }

  async revoke(): Promise<void> {
    this._busy.set(true);
    try {
      await this.engine.revokeFolderAccess();
      this._access.set(EMPTY_FOLDER_ACCESS);
      this._state.set('required');
      this._probe.set(null);
    } catch (error) {
      this.handleFailure(error);
    } finally {
      this._busy.set(false);
    }
  }

  /** Probes the conventional WhatsApp / Business locations. Report only, never a promise. */
  async loadProbe(): Promise<void> {
    try {
      this._probe.set(await this.engine.probe());
    } catch {
      this._probe.set(null);
    }
  }

  clearError(): void {
    this._error.set(null);
  }

  private apply(access: FolderAccessState): void {
    this._access.set(access);
    this._error.set(null);
  }

  private handleFailure(error: unknown): void {
    const failure = toEngineError(error);
    this._error.set(failure.code as NativeErrorCode);
    this._state.set(failure.code === 'FOLDER_PERMISSION_LOST' ? 'lost' : 'error');
  }

  /** Exposed for tests: the codes this service treats as "ask the user again". */
  static isAccessFailure(error: unknown): boolean {
    const failure = error instanceof EngineError ? error : toEngineError(error);
    return failure.code === 'FOLDER_PERMISSION_LOST' || failure.code === 'NO_FOLDER_SELECTED';
  }
}
