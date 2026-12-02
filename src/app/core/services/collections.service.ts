import { Injectable, computed, inject, signal } from '@angular/core';

import { STORAGE_KEYS } from '../constants';
import { MEDIA_ENGINE } from '../engine/media-engine';
import type { CollectionRecordDto } from '../native/status-saver.types';
import { StorageService } from './storage.service';

export interface CollectionView extends CollectionRecordDto {
  readonly count: number;
}

/**
 * User collections.
 *
 * Collections are pure metadata: a name, a cover reference and a list of library item ids.
 * Media bytes are never copied, so deleting a collection can never delete a file.
 *
 * On Android the rows live in the same SQLite database as the download history (schema v3);
 * in the browser they are persisted in Web Storage so the demo remains reviewable.
 */
@Injectable({ providedIn: 'root' })
export class CollectionsService {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly storage = inject(StorageService);

  private readonly _items = signal<readonly CollectionRecordDto[]>([]);
  private readonly _loading = signal(false);

  readonly items = this._items.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly count = computed(() => this._items().length);

  constructor() {
    if (!this.engine.isNative) this._items.set(this.readLocal());
  }

  async load(): Promise<void> {
    if (!this.engine.isNative) {
      this._items.set(this.readLocal());
      return;
    }
    this._loading.set(true);
    try {
      this._items.set(await this.engine.collections());
    } catch {
      this._items.set([]);
    } finally {
      this._loading.set(false);
    }
  }

  withCounts(itemCounts: ReadonlyMap<string, number>): readonly CollectionView[] {
    return this._items().map((collection) => ({
      ...collection,
      count: itemCounts.get(collection.id) ?? 0,
    }));
  }

  byId(id: string): CollectionRecordDto | undefined {
    return this._items().find((collection) => collection.id === id);
  }

  idsFor(itemId: string): readonly string[] {
    return this._items()
      .filter((collection) => collection.itemIds.includes(itemId))
      .map((collection) => collection.id);
  }

  async create(name: string, itemIds: readonly string[] = [], coverUri: string | null = null): Promise<CollectionRecordDto | null> {
    const clean = name.trim();
    if (!clean) return null;
    const now = Date.now();
    const record: CollectionRecordDto = {
      id: `col-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean.slice(0, 60),
      coverUri,
      createdAt: now,
      updatedAt: now,
      itemIds: [...itemIds],
    };
    await this.persist(record);
    this._items.update((current) => [...current, record]);
    this.writeLocalIfDemo();
    return record;
  }

  async rename(id: string, name: string): Promise<boolean> {
    const clean = name.trim();
    const existing = this.byId(id);
    if (!clean || !existing) return false;
    await this.persist({ ...existing, name: clean.slice(0, 60), updatedAt: Date.now() });
    this._items.update((current) =>
      current.map((collection) =>
        collection.id === id
          ? { ...collection, name: clean.slice(0, 60), updatedAt: Date.now() }
          : collection,
      ),
    );
    this.writeLocalIfDemo();
    return true;
  }

  /** Removes the collection only. The media it referenced stays in the Library. */
  async remove(id: string): Promise<boolean> {
    if (this.engine.isNative) {
      try {
        await this.engine.deleteCollection(id);
      } catch {
        return false;
      }
    }
    this._items.update((current) => current.filter((collection) => collection.id !== id));
    this.writeLocalIfDemo();
    return true;
  }

  async addItems(id: string, itemIds: readonly string[]): Promise<number> {
    const existing = this.byId(id);
    if (!existing) return 0;
    const merged = new Set(existing.itemIds);
    let added = 0;
    for (const itemId of itemIds) {
      if (!merged.has(itemId)) {
        merged.add(itemId);
        added += 1;
      }
    }
    if (!added) return 0;
    const next: CollectionRecordDto = { ...existing, itemIds: [...merged], updatedAt: Date.now() };
    await this.persist(next);
    this._items.update((current) => current.map((collection) => (collection.id === id ? next : collection)));
    this.writeLocalIfDemo();
    return added;
  }

  async removeItems(id: string, itemIds: readonly string[]): Promise<boolean> {
    const existing = this.byId(id);
    if (!existing) return false;
    const drop = new Set(itemIds);
    const next: CollectionRecordDto = {
      ...existing,
      itemIds: existing.itemIds.filter((itemId) => !drop.has(itemId)),
      updatedAt: Date.now(),
    };
    await this.persist(next);
    this._items.update((current) => current.map((collection) => (collection.id === id ? next : collection)));
    this.writeLocalIfDemo();
    return true;
  }

  /** Drops ids that no longer exist in the Library, so counts never lie. */
  async prune(validIds: ReadonlySet<string>): Promise<number> {
    let pruned = 0;
    for (const collection of this._items()) {
      const kept = collection.itemIds.filter((id) => validIds.has(id));
      if (kept.length === collection.itemIds.length) continue;
      pruned += collection.itemIds.length - kept.length;
      const next: CollectionRecordDto = { ...collection, itemIds: kept, updatedAt: Date.now() };
      await this.persist(next);
      this._items.update((current) =>
        current.map((candidate) => (candidate.id === collection.id ? next : candidate)),
      );
    }
    if (pruned) this.writeLocalIfDemo();
    return pruned;
  }

  private async persist(record: CollectionRecordDto): Promise<void> {
    if (!this.engine.isNative) return;
    try {
      await this.engine.saveCollection(record);
    } catch {
      /* the in-memory list still reflects the user's intent for this session */
    }
  }

  private readLocal(): readonly CollectionRecordDto[] {
    const raw = this.storage.readJson<unknown>(STORAGE_KEYS.collectionsV2, null);
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry): entry is CollectionRecordDto => {
      if (!entry || typeof entry !== 'object') return false;
      const candidate = entry as Partial<CollectionRecordDto>;
      return (
        typeof candidate.id === 'string' &&
        typeof candidate.name === 'string' &&
        Array.isArray(candidate.itemIds)
      );
    });
  }

  private writeLocalIfDemo(): void {
    if (this.engine.isNative) return;
    this.storage.writeJson(STORAGE_KEYS.collectionsV2, this._items());
  }
}
