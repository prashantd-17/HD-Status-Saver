import { Injectable, computed, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import {
  COLLECTIONS,
  INITIAL_DELETED_IDS,
  INITIAL_FAVOURITE_IDS,
  INITIAL_SAVED_IDS,
  MEDIA_ITEMS,
} from '../data/media.data';
import type { Collection, CollectionWithCount, MediaItem } from '../models/media.model';
import { StorageService } from './storage.service';

/**
 * In-memory media library for Phase 1.
 * Saved / favourite / deleted state lives in signals so every screen reacts instantly
 * (Home strip, Library grid, Statuses badges, Preview actions) and back navigation
 * restores exactly what the user left behind.
 */
@Injectable({ providedIn: 'root' })
export class MediaStore {
  private readonly storage = inject(StorageService);

  private readonly items = signal<readonly MediaItem[]>(MEDIA_ITEMS);
  private readonly savedIds = signal<ReadonlySet<string>>(this.readSet('saved', INITIAL_SAVED_IDS));
  private readonly favouriteIds = signal<ReadonlySet<string>>(
    this.readSet('favourites', INITIAL_FAVOURITE_IDS),
  );
  private readonly deletedIds = signal<ReadonlySet<string>>(new Set(INITIAL_DELETED_IDS));
  private readonly userCollections = signal<readonly Collection[]>([]);

  readonly all = this.items.asReadonly();

  /** Saved and not deleted, newest first. */
  readonly libraryItems = computed(() =>
    this.items()
      .filter((item) => this.savedIds().has(item.id) && !this.deletedIds().has(item.id))
      .sort((a, b) => Date.parse(b.availableAt) - Date.parse(a.availableAt)),
  );

  readonly favouriteItems = computed(() =>
    this.libraryItems().filter((item) => this.favouriteIds().has(item.id)),
  );

  readonly recentItems = computed(() => this.libraryItems().slice(0, 8));

  readonly deletedItems = computed(() =>
    this.items().filter((item) => this.deletedIds().has(item.id)),
  );

  readonly collections = computed<readonly CollectionWithCount[]>(() => {
    const counts = new Map<string, number>();
    for (const item of this.libraryItems()) {
      for (const id of item.collectionIds) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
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

  isFavourite(id: string): boolean {
    return this.favouriteIds().has(id);
  }

  isDeleted(id: string): boolean {
    return this.deletedIds().has(id);
  }

  item(id: string | null | undefined): MediaItem | undefined {
    return this.items().find((media) => media.id === id);
  }

  /** Returns the new favourite state so the caller can confirm with a toast. */
  toggleFavourite(id: string): boolean {
    const next = new Set(this.favouriteIds());
    const nowFavourite = !next.has(id);
    if (nowFavourite) next.add(id);
    else next.delete(id);
    this.favouriteIds.set(next);
    this.persist('favourites', next);
    return nowFavourite;
  }

  markSaved(ids: readonly string[]): void {
    const next = new Set(this.savedIds());
    for (const id of ids) next.add(id);
    this.savedIds.set(next);
    this.persist('saved', next);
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

  /** Bring items back from "Recently deleted" and re-add them to the library. */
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
    this.items.update((items) =>
      items.map((item) =>
        ids.includes(item.id) && !item.collectionIds.includes(collectionId)
          ? { ...item, collectionIds: [...item.collectionIds, collectionId] }
          : item,
      ),
    );
  }

  createCollection(name: string, coverSrc: string): Collection {
    const collection: Collection = {
      id: `col-user-${Date.now()}`,
      name,
      coverSrc,
    };
    this.userCollections.update((current) => [...current, collection]);
    this.storage.writeJson(STORAGE_KEYS.collections, this.userCollections());
    return collection;
  }

  collectionItems(collectionId: string): readonly MediaItem[] {
    return this.libraryItems().filter((item) => item.collectionIds.includes(collectionId));
  }

  private readSet(kind: 'saved' | 'favourites', fallback: readonly string[]): ReadonlySet<string> {
    const key = kind === 'saved' ? STORAGE_KEYS.saved : STORAGE_KEYS.favourites;
    const stored = this.storage.readJson<string[] | null>(key, null);
    return new Set(stored ?? fallback);
  }

  private persist(kind: 'saved' | 'favourites', ids: ReadonlySet<string>): void {
    const key = kind === 'saved' ? STORAGE_KEYS.saved : STORAGE_KEYS.favourites;
    this.storage.writeJson(key, [...ids]);
  }
}
