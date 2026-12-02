import { Injectable, computed, inject, signal } from '@angular/core';

import { errorKeyFor } from '../native/error-keys';
import type { CreationRecord, ExportProgress, ExportRequest } from '../models/creation.model';
import { IDLE_EXPORT } from '../models/creation.model';
import { MediaStore } from '../services/media-store';
import { ToastService } from '../services/toast.service';
import { STUDIO_ENGINE, type StudioExportOutcome } from './studio-engine';

/**
 * Runs an export and, only after the file really exists, registers it with the Library.
 *
 * Order matters: nothing is added to the Library until the engine has written the bytes
 * and returned the metadata row, so a cancelled or failed export never leaves a ghost
 * entry behind.
 */
@Injectable({ providedIn: 'root' })
export class StudioExportService {
  private readonly studio = inject(STUDIO_ENGINE);
  private readonly media = inject(MediaStore);
  private readonly toast = inject(ToastService);

  private readonly _progress = signal<ExportProgress>(IDLE_EXPORT);
  private readonly _errorKey = signal<string | null>(null);

  readonly progress = this._progress.asReadonly();
  readonly errorKey = this._errorKey.asReadonly();
  readonly busy = computed(() => this._progress().active);
  readonly simulated = computed(() => this._progress().stage !== 'done');

  async export(request: ExportRequest): Promise<CreationRecord | null> {
    if (this._progress().active) return null;
    this._errorKey.set(null);
    this._progress.set({ active: true, percent: 0, stage: 'encoding' });
    try {
      const outcome = await this.studio.exportCreation(request, (percent) => {
        this._progress.set({
          active: true,
          percent: Math.min(99, Math.max(0, percent)),
          stage: percent >= 90 ? 'writing' : 'encoding',
        });
      });
      this._progress.set({ active: true, percent: 100, stage: 'registering' });
      this.register(outcome);
      this.toast.show(outcome.simulated ? 'toast.exportedDemo' : 'toast.exported', {
        tone: 'success',
      });
      this._progress.set(IDLE_EXPORT);
      return outcome.record;
    } catch (error) {
      const code = (error as { code?: string } | null)?.code ?? null;
      this._errorKey.set(errorKeyFor(code) ?? 'error.generic');
      this.toast.show(errorKeyFor(code) ?? 'error.generic', { tone: 'error' });
      this._progress.set(IDLE_EXPORT);
      return null;
    }
  }

  /** Convenience for the "share after export" flow on the creator screens. */
  async exportAndShare(request: ExportRequest): Promise<CreationRecord | null> {
    const record = await this.export(request);
    if (!record) return null;
    this.toast.show('toast.created', { tone: 'success' });
    return record;
  }

  /** Used by the video tools, where the device already wrote the file and returned a row. */
  adopt(outcome: StudioExportOutcome): CreationRecord {
    this.register(outcome);
    this.toast.show(outcome.simulated ? 'toast.exportedDemo' : 'toast.exported', { tone: 'success' });
    return outcome.record;
  }

  /** Surfaces a failure in the same words the export sheet uses. */
  reportFailure(error: unknown): void {
    const code = (error as { code?: string } | null)?.code ?? null;
    const key = errorKeyFor(code) ?? 'error.generic';
    this._errorKey.set(key);
    this.toast.show(key, { tone: 'error' });
  }

  private register(outcome: StudioExportOutcome): void {
    this.media.addDownloaded(outcome.dto);
  }
}
