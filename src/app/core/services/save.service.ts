import { Injectable, inject, signal } from '@angular/core';

import type { MediaItem } from '../models/media.model';
import { MediaStore } from './media-store';
import { ToastService } from './toast.service';

export interface SaveResult {
  readonly saved: number;
  readonly failed: number;
  readonly alreadySaved: number;
}

/**
 * Simulated save pipeline.
 *
 * The file system arrives in Phase 2. Until then this reproduces the progress and
 * feedback model exactly — per-item progress, success, "already saved" and failure —
 * so the interaction design is settled before native storage is wired up.
 */
@Injectable({ providedIn: 'root' })
export class SaveService {
  private readonly media = inject(MediaStore);
  private readonly toast = inject(ToastService);

  private readonly progress = signal<ReadonlyMap<string, number>>(new Map());
  readonly progressMap = this.progress.asReadonly();
  readonly activeCount = signal(0);

  isSaving(id: string): boolean {
    return this.progress().has(id);
  }

  progressFor(id: string): number {
    return this.progress().get(id) ?? 0;
  }

  async save(items: readonly MediaItem[]): Promise<SaveResult> {
    let saved = 0;
    let failed = 0;
    let alreadySaved = 0;

    this.activeCount.update((count) => count + 1);
    try {
      for (const item of items) {
        if (this.media.isSaved(item.id)) {
          alreadySaved++;
          continue;
        }
        const ok = await this.simulate(item);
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

    this.report({ saved, failed, alreadySaved });
    return { saved, failed, alreadySaved };
  }

  private simulate(item: MediaItem): Promise<boolean> {
    return new Promise((resolve) => {
      let value = 0;
      const step = () => {
        value = Math.min(100, value + 8 + Math.random() * 10);
        this.setProgress(item.id, Math.round(value));

        const shouldFail = item.simulatedSaveError && value > 55;
        if (shouldFail) {
          this.clearProgress(item.id);
          resolve(false);
          return;
        }
        if (value >= 100) {
          this.clearProgress(item.id);
          resolve(true);
          return;
        }
        setTimeout(step, 85);
      };
      setTimeout(step, 60);
    });
  }

  private setProgress(id: string, value: number): void {
    const next = new Map(this.progress());
    next.set(id, value);
    this.progress.set(next);
  }

  private clearProgress(id: string): void {
    const next = new Map(this.progress());
    next.delete(id);
    this.progress.set(next);
  }

  private report(result: SaveResult): void {
    const { saved, failed, alreadySaved } = result;

    if (saved === 0 && failed === 0 && alreadySaved > 0) {
      this.toast.show('toast.alreadySaved', { tone: 'info' });
      return;
    }
    if (saved === 0 && failed > 0) {
      this.toast.show('toast.saveFailed', { tone: 'error' });
      return;
    }
    if (failed > 0) {
      this.toast.show('toast.partialSaved', {
        tone: 'error',
        params: { saved, failed },
      });
      return;
    }
    if (saved === 1) {
      this.toast.show('toast.savedOne');
      return;
    }
    this.toast.show('toast.savedMany', { params: { count: saved } });
  }
}
