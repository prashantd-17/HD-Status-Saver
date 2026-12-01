import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import { toEngineError } from '../engine/engine-error';
import { errorKeyFor } from '../native/error-keys';
import type { StatusMediaDto } from '../native/status-saver.types';
import type { MediaItem } from '../models/media.model';
import { MediaStore } from './media-store';
import { ToastService } from './toast.service';

export interface SaveResult {
  readonly saved: number;
  readonly failed: number;
  readonly alreadySaved: number;
  /** True when nothing was written (browser demo). The UI must say so. */
  readonly simulated: boolean;
  readonly codes: readonly string[];
}

const EMPTY_RESULT: SaveResult = {
  saved: 0,
  failed: 0,
  alreadySaved: 0,
  simulated: false,
  codes: [],
};

/**
 * Copying status media into the gallery.
 *
 * Success is reported only after the native engine has read the written file back and
 * verified its size. Failures carry their code so the toast can explain *why* (no space,
 * source gone, permission revoked) instead of a generic "could not save".
 */
@Injectable({ providedIn: 'root' })
export class SaveService {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly media = inject(MediaStore);
  private readonly toast = inject(ToastService);

  private readonly progress = signal<ReadonlyMap<string, number>>(new Map());
  readonly progressMap = this.progress.asReadonly();
  readonly activeCount = signal(0);
  private readonly failures = signal<readonly string[]>([]);
  readonly lastFailureCode = computed(() => this.failures()[0] ?? null);

  private detachProgress: (() => void) | undefined;

  constructor() {
    if (this.engine.isNative) {
      this.detachProgress = this.engine.progress((event) => {
        this.setProgress(event.id, Math.min(99, Math.max(0, event.percent)));
      });
    }
  }

  isSaving(id: string): boolean {
    return this.progress().has(id);
  }

  progressFor(id: string): number {
    return this.progress().get(id) ?? 0;
  }

  async save(items: readonly MediaItem[]): Promise<SaveResult> {
    if (!items.length) return EMPTY_RESULT;
    if (!this.engine.writesFiles) return this.simulate(items);

    const pending = items.filter((item) => !this.media.isSavedMedia(item));
    const alreadySaved = items.length - pending.length;
    if (!pending.length) {
      this.toast.show('toast.alreadySaved', { tone: 'info' });
      return { ...EMPTY_RESULT, alreadySaved };
    }

    const dtos: StatusMediaDto[] = [];
    for (const item of pending) {
      const dto = this.toDto(item);
      if (dto) dtos.push(dto);
    }
    const unusable = pending.length - dtos.length;
    if (!dtos.length) {
      this.toast.show('toast.saveFailed', { tone: 'error' });
      return { ...EMPTY_RESULT, failed: items.length, alreadySaved };
    }

    this.failures.set([]);
    this.activeCount.update((count) => count + 1);
    try {
      if (dtos.length === 1) return await this.saveOne(dtos[0], alreadySaved);
      return await this.saveMany(dtos, alreadySaved + unusable);
    } finally {
      this.activeCount.update((count) => Math.max(0, count - 1));
      for (const dto of dtos) this.clearProgress(dto.id);
    }
  }

  private async saveOne(dto: StatusMediaDto, alreadySaved: number): Promise<SaveResult> {
    try {
      const outcome = await this.engine.download(dto);
      this.setProgress(dto.id, 100);
      this.media.addDownloaded(outcome.record);
      if (outcome.duplicate) {
        this.toast.show('toast.alreadySaved', { tone: 'info' });
        return { saved: 0, failed: 0, alreadySaved: alreadySaved + 1, simulated: false, codes: [] };
      }
      this.toast.show('toast.savedOne');
      return { saved: 1, failed: 0, alreadySaved, simulated: false, codes: [] };
    } catch (error) {
      const code = toEngineError(error).code;
      this.failures.set([code]);
      this.toast.show(errorKeyFor(code) ?? 'toast.saveFailed', { tone: 'error' });
      return { saved: 0, failed: 1, alreadySaved, simulated: false, codes: [code] };
    }
  }

  private async saveMany(dtos: readonly StatusMediaDto[], alreadySaved: number): Promise<SaveResult> {
    try {
      const batch = await this.engine.downloadMany(dtos);
      for (const outcome of batch.saved) this.media.addDownloaded(outcome.record);
      const codes = batch.failed.map((failure) => failure.code);
      if (codes.length) this.failures.set(codes);
      const saved = batch.savedCount;
      const failed = batch.failedCount;
      const duplicates = batch.duplicateCount;
      this.report(saved, failed, alreadySaved + duplicates, codes);
      return { saved, failed, alreadySaved: alreadySaved + duplicates, simulated: false, codes };
    } catch (error) {
      const code = toEngineError(error).code;
      this.failures.set([code]);
      this.toast.show(errorKeyFor(code) ?? 'toast.saveFailed', { tone: 'error' });
      return { saved: 0, failed: dtos.length, alreadySaved, simulated: false, codes: [code] };
    }
  }

  private report(saved: number, failed: number, alreadySaved: number, codes: readonly string[]): void {
    if (saved === 0 && failed === 0 && alreadySaved > 0) {
      this.toast.show('toast.alreadySaved', { tone: 'info' });
      return;
    }
    if (saved === 0 && failed > 0) {
      this.toast.show(errorKeyFor(codes[0]) ?? 'toast.saveFailed', { tone: 'error' });
      return;
    }
    if (failed > 0) {
      this.toast.show('toast.partialSaved', { tone: 'error', params: { saved, failed } });
      return;
    }
    if (saved === 1) {
      this.toast.show('toast.savedOne');
      return;
    }
    this.toast.show('toast.savedMany', { params: { count: saved } });
  }

  /** Browser demo: no file is written, and the toast says exactly that. */
  private async simulate(items: readonly MediaItem[]): Promise<SaveResult> {
    this.activeCount.update((count) => count + 1);
    let saved = 0;
    let failed = 0;
    const alreadySaved = items.filter((item) => this.media.isSaved(item.id)).length;
    try {
      for (const item of items) {
        if (this.media.isSaved(item.id)) continue;
        const ok = await this.simulateOne(item);
        if (ok) {
          this.media.markSaved([item.id]);
          saved++;
        } else {
          failed++;
        }
      }
    } finally {
      this.activeCount.update((count) => Math.max(0, count - 1));
    }
    this.toast.show('toast.simulatedSave', {
      tone: failed ? 'error' : 'info',
      params: { saved, failed },
    });
    return { saved, failed, alreadySaved, simulated: true, codes: [] };
  }

  private simulateOne(item: MediaItem): Promise<boolean> {
    return new Promise((resolve) => {
      let value = 0;
      const step = (): void => {
        value = Math.min(100, value + 10 + Math.random() * 12);
        this.setProgress(item.id, Math.round(value));
        if (value >= 100) {
          this.clearProgress(item.id);
          resolve(true);
          return;
        }
        setTimeout(step, 70);
      };
      setTimeout(step, 50);
    });
  }

  /** MediaItem → native payload; only possible for items backed by a real URI. */
  private toDto(item: MediaItem): StatusMediaDto | null {
    if (!item.sourceUri || !item.fileName || !item.mimeType) return null;
    return {
      id: item.nativeId ?? item.id,
      fileName: item.fileName,
      mimeType: item.mimeType,
      mediaType: item.kind,
      sourceUri: item.sourceUri,
      previewUri: item.previewSrc ?? item.sourceUri,
      thumbnailUri: item.thumbnailSrc ?? null,
      fileSize: item.sizeBytes,
      lastModified: Date.parse(item.availableAt) || Date.now(),
      sourceApplication: item.sourceApplication ?? 'unknown',
      origin: item.origin === 'import' ? 'import' : 'status',
    };
  }

  private setProgress(id: string, value: number): void {
    const next = new Map(this.progress());
    next.set(id, value);
    this.progress.set(next);
  }

  private clearProgress(id: string): void {
    if (!this.progress().has(id)) return;
    const next = new Map(this.progress());
    next.delete(id);
    this.progress.set(next);
  }

  /** Releases the native progress listener (the root service lives for the app lifetime). */
  dispose(): void {
    this.detachProgress?.();
  }
}
