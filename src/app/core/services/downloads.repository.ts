import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import type { DownloadRecordDto } from '../native/status-saver.types';

/**
 * Local download history.
 *
 * Metadata comes from SQLite on Android (through the plugin) and from Web Storage in the
 * browser demo. Media bytes are never held here — only the content URI, size and time.
 */
@Injectable({ providedIn: 'root' })
export class DownloadsRepository {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly storageKey = 'hds.downloads.demo';

  private readonly _records = signal<readonly DownloadRecordDto[]>([]);
  private readonly _loading = signal(false);
  private readonly _stale = signal<readonly string[]>([]);

  readonly records = this._records.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly staleIds = this._stale.asReadonly();
  readonly count = computed(() => this._records().length);
  readonly totalBytes = computed(() =>
    this._records().reduce((total, record) => total + record.fileSize, 0),
  );

  async load(): Promise<void> {
    this._loading.set(true);
    try {
      if (this.engine.isNative) {
        this._records.set(await this.engine.downloads());
      } else {
        this._records.set(this.readDemoRecords());
      }
    } catch {
      this._records.set([]);
    } finally {
      this._loading.set(false);
    }
  }

  /** Re-reads history after a save so every screen sees the same rows. */
  async refresh(): Promise<void> {
    await this.load();
  }

  /** Finds stale metadata (file deleted outside the app) and returns how many were found. */
  async checkIntegrity(prune = false): Promise<number> {
    if (!this.engine.isNative) return 0;
    try {
      const stale = await this.engine.verifyDownloads(prune);
      this._stale.set(stale);
      if (prune && stale.length) await this.load();
      return stale.length;
    } catch {
      return 0;
    }
  }

  /** Removes a history row, optionally deleting the gallery copy too. */
  async remove(id: string, deleteFile: boolean): Promise<{ removed: boolean; fileDeleted: boolean }> {
    const result = this.engine.isNative
      ? await this.engine.deleteDownload(id, deleteFile)
      : { removed: true, fileDeleted: false };
    if (result.removed) {
      this._records.set(this._records().filter((record) => record.id !== id));
      if (!this.engine.isNative) this.writeDemoRecords(this._records());
    }
    return result;
  }

  /** Keeps the in-memory list in step with a save that just happened. */
  add(record: DownloadRecordDto): void {
    if (this._records().some((existing) => existing.id === record.id)) return;
    this._records.set([record, ...this._records()]);
    if (!this.engine.isNative) this.writeDemoRecords(this._records());
  }

  find(id: string): DownloadRecordDto | undefined {
    return this._records().find((record) => record.id === id);
  }

  private readDemoRecords(): readonly DownloadRecordDto[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as DownloadRecordDto[]) : [];
    } catch {
      return [];
    }
  }

  private writeDemoRecords(records: readonly DownloadRecordDto[]): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(records));
    } catch {
      /* storage blocked — history stays in memory for this session */
    }
  }
}
