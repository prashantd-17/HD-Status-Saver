import { Injectable, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import { StorageService } from './storage.service';

export type DownloadQuality = 'original' | 'high';

export interface Preferences {
  readonly saveToGallery: boolean;
  readonly autoSave: boolean;
  readonly quality: DownloadQuality;
  readonly vaultLock: boolean;
  readonly hideVault: boolean;
}

const DEFAULTS: Preferences = {
  saveToGallery: true,
  autoSave: false,
  quality: 'original',
  vaultLock: true,
  hideVault: false,
};

/**
 * Download / privacy preferences. Persisted locally; Phase 1 does not act on them yet
 * (no file access), but the values drive the UI so the flow can be reviewed.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly storage = inject(StorageService);

  private readonly state = signal<Preferences>({
    ...DEFAULTS,
    ...this.storage.readJson<Partial<Preferences>>(STORAGE_KEYS.preferences, {}),
  });

  readonly preferences = this.state.asReadonly();

  update(patch: Partial<Preferences>): void {
    const next = { ...this.state(), ...patch };
    this.state.set(next);
    this.storage.writeJson(STORAGE_KEYS.preferences, next);
  }

  toggle(key: 'saveToGallery' | 'autoSave' | 'vaultLock' | 'hideVault'): boolean {
    const next = !this.state()[key];
    this.update({ [key]: next });
    return next;
  }
}
