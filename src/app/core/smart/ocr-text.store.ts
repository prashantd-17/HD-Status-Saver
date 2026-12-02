import { Injectable, computed, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import { StorageService } from '../services/storage.service';

interface OcrEntry {
  readonly text: string;
  /** ISO timestamp of the recognition run. */
  readonly at: string;
  readonly script?: string;
}

/**
 * OCR text that the user has already extracted, kept on the device so Smart Search can find
 * a photo by words that are *inside* it.
 *
 * Only text the user explicitly recognised is stored — nothing is scanned in the background.
 * Entries are capped so a long session cannot grow without bound, and clearing is one tap
 * from the OCR screen.
 */
@Injectable({ providedIn: 'root' })
export class OcrTextStore {
  private static readonly MAX_ENTRIES = 500;

  private readonly storage = inject(StorageService);
  private readonly entries = signal<Readonly<Record<string, OcrEntry>>>(
    this.storage.readJson<Record<string, OcrEntry>>(STORAGE_KEYS.ocrText, {}),
  );

  readonly count = computed(() => Object.keys(this.entries()).length);
  readonly byId = computed(() => new Map(Object.entries(this.entries())));

  get(mediaId: string): string {
    return this.entries()[mediaId]?.text ?? '';
  }

  /** Store (or replace) the recognised text for one item. Empty results are not stored. */
  put(mediaId: string, text: string, script?: string): void {
    const clean = text.trim();
    if (!clean) return;
    const next = { ...this.entries() };
    next[mediaId] = { text: clean, at: new Date().toISOString(), script };
    this.commit(next);
  }

  remove(mediaId: string): void {
    if (!(mediaId in this.entries())) return;
    const next = { ...this.entries() };
    delete next[mediaId];
    this.commit(next);
  }

  clear(): void {
    this.commit({});
  }

  private commit(next: Record<string, OcrEntry>): void {
    const keys = Object.keys(next);
    if (keys.length > OcrTextStore.MAX_ENTRIES) {
      // Drop the oldest first so recent recognition survives.
      const trimmed = keys
        .sort((a, b) => Date.parse(next[a].at) - Date.parse(next[b].at))
        .slice(keys.length - OcrTextStore.MAX_ENTRIES);
      const kept: Record<string, OcrEntry> = {};
      for (const key of trimmed) kept[key] = next[key];
      next = kept;
    }
    this.entries.set(next);
    this.storage.write(STORAGE_KEYS.ocrText, JSON.stringify(next));
  }
}
