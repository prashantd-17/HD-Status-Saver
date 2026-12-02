import { Injectable, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import { StorageService } from './storage.service';

export type DownloadQuality = 'original' | 'high';
export type VideoQuality = 'original' | 'high' | 'medium';
export type VideoResolution = 'original' | '1080' | '720' | '480';
export type DuplicatePolicy = 'ask' | 'skip' | 'keep';
export type LibraryViewPref = 'grid' | 'list';
export type TrashRetention = 7 | 14 | 30;

/**
 * Every user preference, in one typed record.
 *
 * Everything here drives real behaviour (a toggle with nothing behind it is not shipped);
 * the only entries allowed to be inert are the ones documented in `docs/PHASE-5-REPORT.md`
 * as "stored for a later phase" — and there are none in this list.
 */
export interface Preferences {
  /* General */
  readonly saveToGallery: boolean;
  readonly autoSave: boolean;
  readonly autoRefresh: boolean;
  readonly defaultView: LibraryViewPref;
  readonly confirmDelete: boolean;

  /* Media */
  readonly quality: DownloadQuality;
  readonly imageQuality: number;
  readonly videoQuality: VideoQuality;
  readonly videoResolution: VideoResolution;
  readonly preserveOriginal: boolean;
  readonly duplicatePolicy: DuplicatePolicy;

  /* Feedback */
  readonly notifications: boolean;
  readonly notificationDownloads: boolean;
  readonly notificationExports: boolean;

  /* Privacy */
  readonly vaultLock: boolean;
  readonly hideVault: boolean;
  readonly appLock: boolean;
  readonly trashRetention: TrashRetention;
}

export const DEFAULT_PREFERENCES: Preferences = {
  saveToGallery: true,
  autoSave: false,
  autoRefresh: true,
  defaultView: 'grid',
  confirmDelete: true,
  quality: 'original',
  imageQuality: 92,
  videoQuality: 'high',
  videoResolution: 'original',
  preserveOriginal: true,
  duplicatePolicy: 'ask',
  notifications: true,
  notificationDownloads: true,
  notificationExports: true,
  vaultLock: true,
  hideVault: false,
  appLock: false,
  trashRetention: 7,
};

const BOOLEAN_KEYS = [
  'saveToGallery',
  'autoSave',
  'autoRefresh',
  'confirmDelete',
  'preserveOriginal',
  'notifications',
  'notificationDownloads',
  'notificationExports',
  'vaultLock',
  'hideVault',
  'appLock',
] as const;

const ENUM_KEYS: Record<string, readonly unknown[]> = {
  defaultView: ['grid', 'list'],
  quality: ['original', 'high'],
  videoQuality: ['original', 'high', 'medium'],
  videoResolution: ['original', '1080', '720', '480'],
  duplicatePolicy: ['ask', 'skip', 'keep'],
  trashRetention: [7, 14, 30],
};

/** Keeps a stored value only when it is the right type and inside the allowed set. */
function sanitise(raw: Partial<Preferences> | null): Preferences {
  const next: Preferences = { ...DEFAULT_PREFERENCES };
  if (!raw || typeof raw !== 'object') return next;
  const patch: Record<string, unknown> = { ...next };
  for (const key of BOOLEAN_KEYS) {
    if (typeof raw[key] === 'boolean') patch[key] = raw[key];
  }
  for (const [key, allowed] of Object.entries(ENUM_KEYS)) {
    const value = (raw as Record<string, unknown>)[key];
    if (allowed.includes(value)) patch[key] = value;
  }
  if (typeof raw.imageQuality === 'number' && Number.isFinite(raw.imageQuality)) {
    patch['imageQuality'] = Math.min(100, Math.max(60, Math.round(raw.imageQuality)));
  }
  return patch as unknown as Preferences;
}

/**
 * Persistent user preferences.
 *
 * Stored as one JSON blob in Web Storage. Writes are best-effort: a blocked or full store
 * must never break the app, so the in-memory signal stays authoritative for the session.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly storage = inject(StorageService);

  private readonly state = signal<Preferences>(
    sanitise(this.storage.readJson<Partial<Preferences>>(STORAGE_KEYS.preferences, {})),
  );

  readonly preferences = this.state.asReadonly();

  get current(): Preferences {
    return this.state();
  }

  update(patch: Partial<Preferences>): void {
    const next = sanitise({ ...this.state(), ...patch });
    this.state.set(next);
    this.storage.writeJson(STORAGE_KEYS.preferences, next);
  }

  toggle(
    key:
      | 'saveToGallery'
      | 'autoSave'
      | 'autoRefresh'
      | 'confirmDelete'
      | 'preserveOriginal'
      | 'notifications'
      | 'notificationDownloads'
      | 'notificationExports'
      | 'vaultLock'
      | 'hideVault'
      | 'appLock',
  ): boolean {
    const next = !this.state()[key];
    this.update({ [key]: next });
    return next;
  }

  /** Restores defaults. Callers clear their own derived state (history, search terms). */
  reset(): void {
    this.state.set({ ...DEFAULT_PREFERENCES });
    this.storage.writeJson(STORAGE_KEYS.preferences, DEFAULT_PREFERENCES);
  }
}
