import { Injectable, computed, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import {
  COLLECTIONS,
  INITIAL_DELETED_IDS,
  INITIAL_FAVOURITE_IDS,
  INITIAL_SAVED_IDS,
  MEDIA_ITEMS,
} from '../data/media.data';
import { downloadToMediaItem } from '../engine/media-mapper';
import { MEDIA_ENGINE } from '../engine/media-engine';
import { STUDIO_ENGINE } from '../studio/studio-engine';
import type { Collection, CollectionWithCount, MediaItem } from '../models/media.model';
import type { DownloadRecordDto } from '../native/status-saver.types';
import { DownloadsRepository } from './downloads.repository';
import { StatusStore } from './status-store';
import { StorageService } from './storage.service';

/**
 * Everything the user can open: their saved downloads on Android, and the demo
 * catalogue in a browser. The two modes share one reactive surface, so Home, Library and
 * Preview never branch on platform.
 *
 * On Android the library *is* the SQLite download history — deleting a row is deleting
 * from the app's history, and deleting the file is a separate, explicit choice.
 */
@Injectable({ providedIn: 'root' })
export class MediaStore {
  private readonly storage = inject(StorageService);
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly studio = inject(STUDIO_ENGINE);
  private readonly downloads = inject(DownloadsRepository);
  private readonly statuses = inject(StatusStore);

  private readonly demoItems = signal<readonly MediaItem[]>(MEDIA_ITEMS);
  private readonly downloadItems = signal<readonly MediaItem[]>([]);
  private readonly savedIds = signal<ReadonlySet<string>>(this.readSet('saved', INITIAL_SAVED_IDS));
  private readonly favouriteIds = signal<ReadonlySet<string>>(
    this.readSet('favourites', INITIAL_FAVOURITE_IDS),
  );
  private readonly deletedIds = signal<ReadonlySet<string>>(new Set(INITIAL_DELETED_IDS));
  private readonly userCollections = signal<readonly Collection[]>([]);
  private readonly libraryBusy = signal(false);

  readonly isNative = this.engine.isNative;
  readonly loading = this.libraryBusy.asReadonly();

  constructor() {
    if (this.engine.isNative) {
      void this.loadLibrary();
      void this.loadFavourites();
    } else {
      // Studio exports live in IndexedDB; recreate their object URLs before the Library reads them.
      void this.studio.hydrate().finally(() => void this.loadLibrary());
    }
  }

  readonly all = computed<readonly MediaItem[]>(() =>
    this.engine.isNative ? this.downloadItems() : this.demoItems(),
  );

  /**
   * Saved library, newest first: the device's saved copies plus anything the Creative
   * Studio exported. Creations are ordinary download rows, so preview, share, favourite
   * and deletion already work on them.
   */
  readonly libraryItems = computed<readonly MediaItem[]>(() => {
    const exports = this.downloadItems();
    const demo = this.engine.isNative
      ? []
      : this.demoItems().filter(
          (item) => this.savedIds().has(item.id) && !this.deletedIds().has(item.id),
        );
    return [...demo, ...exports].sort(
      (a, b) => Date.parse(b.availableAt) - Date.parse(a.availableAt),
    );
  });

  /** Everything the studio produced, newest first. */
  readonly creationItems = computed<readonly MediaItem[]>(() =>
    this.downloadItems().filter((item) => !!item.creationCategory),
  );

  readonly favouriteItems = computed(() =>
    this.libraryItems().filter((item) => this.favouriteIds().has(item.id)),
  );

  readonly recentItems = computed(() => this.libraryItems().slice(0, 8));

  readonly deletedItems = computed<readonly MediaItem[]>(() =>
    this.engine.isNative
      ? []
      : this.demoItems().filter((item) => this.deletedIds().has(item.id)),
  );

  readonly collections = computed<readonly CollectionWithCount[]>(() => {
    const counts = new Map<string, number>();
    for (const item of this.libraryItems()) {
      for (const id of item.collectionIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return [...COLLECTIONS, ...this.userCollections()].map((collection) => ({
      ...collection,
      count: counts.get(collection.id) ?? 0,
    }));
  });

  readonly totalBytes = computed(() =>
    this.libraryItems().reduce((total, item) => total + item.sizeBytes, 0),
  );

  isSaved(id: string): boolean {
    return this.savedIds().has(id);
  }

  /** Downloaded-status check that works for status items and library items alike. */
  isSavedMedia(item: MediaItem): boolean {
    if (!this.engine.isNative) return this.isSaved(item.id);
    if (item.downloadRecordId) return true;
    return this.downloads
      .records()
      .some(
        (record) =>
          record.originalFileName === item.fileName && record.fileSize === item.sizeBytes,
      );
  }

  isFavourite(id: string): boolean {
    return this.favouriteIds().has(id);
  }

  isDeleted(id: string): boolean {
    return this.deletedIds().has(id);
  }

  /** Finds an item in the library, the demo catalogue or the current status scan. */
  item(id: string | null | undefined): MediaItem | undefined {
    if (!id) return undefined;
    return (
      this.downloadItems().find((media) => media.id === id) ??
      this.demoItems().find((media) => media.id === id) ??
      this.statuses.items().find((media) => media.id === id)
    );
  }

  /** Returns the new favourite state so the caller can confirm with a toast. */
  toggleFavourite(id: string): boolean {
    const next = new Set(this.favouriteIds());
    const nowFavourite = !next.has(id);
    if (nowFavourite) next.add(id);
    else next.delete(id);
    this.favouriteIds.set(next);
    this.persist('favourites', next);
    if (this.engine.isNative) {
      void this.engine.toggleFavorite(id).catch(() => {
        /* keep the optimistic state; the next load reconciles with SQLite */
      });
    }
    return nowFavourite;
  }

  markSaved(ids: readonly string[]): void {
    const next = new Set(this.savedIds());
    for (const id of ids) next.add(id);
    this.savedIds.set(next);
    this.persist('saved', next);
  }

  /** Called after a native save so the new row appears everywhere immediately. */
  async refreshLibrary(): Promise<void> {
    await this.loadLibrary();
  }

  addDownloaded(record: DownloadRecordDto): void {
    this.downloads.add(record);
    this.syncDownloads();
  }

  /**
   * Removes items from history, optionally deleting the gallery file too.
   * Never touches the original WhatsApp file — the engine only knows saved copies.
   */
  async removeDownloads(
    items: readonly MediaItem[],
    deleteFile: boolean,
  ): Promise<{ removed: number; deletedFiles: number }> {
    if (!this.engine.isNative) {
      let removed = 0;
      for (const item of items) {
        if (item.creationCategory && item.downloadRecordId) {
          await this.studio
            .deleteCreation(item.downloadRecordId, deleteFile)
            .catch(() => undefined);
        }
        removed += 1;
      }
      if (removed) await this.loadLibrary();
      return { removed, deletedFiles: deleteFile ? removed : 0 };
    }
    let removed = 0;
    let deletedFiles = 0;
    for (const item of items) {
      const id = item.downloadRecordId;
      if (!id) continue;
      try {
        const result = await this.downloads.remove(id, deleteFile);
        if (result.removed) removed++;
        if (result.fileDeleted) deletedFiles++;
      } catch {
        /* a single failure must not abort the batch */
      }
    }
    this.syncDownloads();
    return { removed, deletedFiles };
  }

  moveToDeleted(ids: readonly string[]): void {
    const nextDeleted = new Set(this.deletedIds());
    const nextSaved = new Set(this.savedIds());
    for (const id of ids) {
      nextDeleted.add(id);
      nextSaved.delete(id);
    }
    this.deletedIds.set(nextDeleted);
    this.savedIds.set(nextSaved);
    this.persist('saved', nextSaved);
  }

  restore(ids: readonly string[]): void {
    const nextDeleted = new Set(this.deletedIds());
    const nextSaved = new Set(this.savedIds());
    for (const id of ids) {
      nextDeleted.delete(id);
      nextSaved.add(id);
    }
    this.deletedIds.set(nextDeleted);
    this.savedIds.set(nextSaved);
    this.persist('saved', nextSaved);
  }

  addToCollection(ids: readonly string[], collectionId: string): void {
    this.demoItems.update((items) =>
      items.map((item) =>
        ids.includes(item.id) && !item.collectionIds.includes(collectionId)
          ? { ...item, collectionIds: [...item.collectionIds, collectionId] }
          : item,
      ),
    );
  }

  createCollection(name: string, coverSrc: string): Collection {
    const collection: Collection = { id: `col-user-${Date.now()}`, name, coverSrc };
    this.userCollections.update((current) => [...current, collection]);
    this.storage.writeJson(STORAGE_KEYS.collections, this.userCollections());
    return collection;
  }

  collectionItems(collectionId: string): readonly MediaItem[] {
    return this.libraryItems().filter((item) => item.collectionIds.includes(collectionId));
  }

  private async loadLibrary(): Promise<void> {
    this.libraryBusy.set(true);
    try {
      await this.downloads.load();
      this.syncDownloads();
      void this.downloads.checkIntegrity(true);
    } finally {
      this.libraryBusy.set(false);
    }
  }

  private syncDownloads(): void {
    this.downloadItems.set(
      this.downloads.records().map((record) => downloadToMediaItem(record, this.engine)),
    );
  }

  private async loadFavourites(): Promise<void> {
    try {
      const ids = await this.engine.favorites();
      if (!ids.length) return;
      this.favouriteIds.set(new Set([...this.favouriteIds(), ...ids]));
    } catch {
      /* favourites are a convenience; failure must not block the library */
    }
  }

  private readSet(kind: 'saved' | 'favourites', fallback: readonly string[]): ReadonlySet<string> {
    const key = kind === 'saved' ? STORAGE_KEYS.saved : STORAGE_KEYS.favourites;
    const stored = this.storage.readJson<string[] | null>(key, null);
    // The demo catalogue's saved/favourite defaults only apply on the web.
    if (this.engine.isNative) return new Set(stored ?? []);
    return new Set(stored ?? fallback);
  }

  private persist(kind: 'saved' | 'favourites', ids: ReadonlySet<string>): void {
    const key = kind === 'saved' ? STORAGE_KEYS.saved : STORAGE_KEYS.favourites;
    this.storage.writeJson(key, [...ids]);
  }
}
