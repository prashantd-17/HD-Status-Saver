import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import type { TrashRecordDto } from '../native/status-saver.types';
import { PreferencesService } from './preferences.service';
import { ToastService } from './toast.service';

/**
 * Recently Deleted.
 *
 * On Android the file is moved into app-private storage and the row records when it expires;
 * the app can therefore restore it. Nothing here ever touches WhatsApp's own folder, and the
 * UI never promises recovery when the app no longer holds the bytes.
 */
@Injectable({ providedIn: 'root' })
export class TrashService {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly prefs = inject(PreferencesService);
  private readonly toast = inject(ToastService);

  private readonly _items = signal<readonly TrashRecordDto[]>([]);
  private readonly _loading = signal(false);

  readonly items = this._items.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly count = computed(() => this._items().length);
  readonly totalBytes = computed(() =>
    this._items().reduce((total, record) => total + record.fileSize, 0),
  );
  readonly retentionDays = computed(() => this.prefs.preferences().trashRetention);

  async load(): Promise<void> {
    if (!this.engine.isNative) {
      this._items.set([]);
      return;
    }
    this._loading.set(true);
    try {
      this._items.set(await this.engine.trash());
    } catch {
      this._items.set([]);
    } finally {
      this._loading.set(false);
    }
  }

  /** Moves a saved file into the trash. Returns false when the platform cannot do it. */
  async move(id: string): Promise<boolean> {
    if (!this.engine.isNative) return false;
    try {
      const record = await this.engine.trashDownload(id);
      this._items.update((current) => [record, ...current]);
      return true;
    } catch {
      return false;
    }
  }

  async restore(id: string): Promise<boolean> {
    try {
      const restored = await this.engine.restoreTrash(id);
      if (restored) {
        this._items.update((current) => current.filter((record) => record.id !== id));
        this.toast.show('toast.restored');
      }
      return restored;
    } catch {
      this.toast.show('toast.saveFailed', { tone: 'error' });
      return false;
    }
  }

  async deleteForever(id: string): Promise<boolean> {
    try {
      const deleted = await this.engine.deleteTrash(id);
      if (deleted) this._items.update((current) => current.filter((record) => record.id !== id));
      return deleted;
    } catch {
      return false;
    }
  }

  async empty(): Promise<number> {
    try {
      const removed = await this.engine.emptyTrash();
      if (removed) this._items.set([]);
      return removed;
    } catch {
      return 0;
    }
  }

  /** Files past their retention date are removed by the native layer on load; this mirrors it. */
  expired(record: TrashRecordDto, now = Date.now()): boolean {
    return record.expiresAt > 0 && record.expiresAt < now;
  }
}
