import { Injectable, computed, inject, signal } from '@angular/core';

import { TranslationService } from '../../i18n/translation.service';
import type { MediaItem, MediaSource } from '../models/media.model';
import { MediaStore } from './media-store';
import { matchesQuery } from '../utils/media-search';

export type LibraryTab = 'all' | 'images' | 'videos' | 'favorites';
export type LibrarySort = 'newest' | 'oldest' | 'largest' | 'smallest';
export type LibraryView = 'grid' | 'list';

/**
 * Library browsing state lives in a root service so tabs, sorting, filters, search and
 * selection survive navigation to the media preview and back.
 */
@Injectable({ providedIn: 'root' })
export class LibraryViewStore {
  private readonly media = inject(MediaStore);
  private readonly i18n = inject(TranslationService);

  readonly tab = signal<LibraryTab>('all');
  readonly sort = signal<LibrarySort>('newest');
  readonly view = signal<LibraryView>('grid');
  readonly query = signal('');
  readonly kindFilter = signal<'all' | 'image' | 'video'>('all');
  readonly sourceFilter = signal<ReadonlySet<MediaSource>>(new Set());
  readonly selection = signal<ReadonlySet<string>>(new Set());

  readonly selectedCount = computed(() => this.selection().size);
  readonly isSelecting = computed(() => this.selection().size > 0);
  readonly filtersActive = computed(
    () => this.kindFilter() !== 'all' || this.sourceFilter().size > 0,
  );

  readonly items = computed<readonly MediaItem[]>(() => {
    const query = this.query().trim();
    const sourceFilter = this.sourceFilter();

    const base = this.media
      .libraryItems()
      .filter((item) => {
        switch (this.tab()) {
          case 'images':
            return item.kind === 'image';
          case 'videos':
            return item.kind === 'video';
          case 'favorites':
            return this.media.isFavourite(item.id);
          default:
            return true;
        }
      })
      .filter((item) => this.kindFilter() === 'all' || item.kind === this.kindFilter())
      .filter((item) => sourceFilter.size === 0 || sourceFilter.has(item.source))
      .filter((item) =>
        query
          ? matchesQuery(
              item,
              query,
              this.i18n.t(item.kind === 'image' ? 'meta.image' : 'meta.video'),
            )
          : true,
      );

    const sorted = [...base];
    switch (this.sort()) {
      case 'oldest':
        sorted.sort((a, b) => Date.parse(a.availableAt) - Date.parse(b.availableAt));
        break;
      case 'largest':
        sorted.sort((a, b) => b.sizeBytes - a.sizeBytes);
        break;
      case 'smallest':
        sorted.sort((a, b) => a.sizeBytes - b.sizeBytes);
        break;
      default:
        sorted.sort((a, b) => Date.parse(b.availableAt) - Date.parse(a.availableAt));
    }
    return sorted;
  });

  readonly allVisibleSelected = computed(() => {
    const items = this.items();
    return items.length > 0 && items.every((item) => this.selection().has(item.id));
  });

  setTab(tab: LibraryTab): void {
    this.tab.set(tab);
    this.clearSelection();
  }

  setQuery(query: string): void {
    this.query.set(query);
  }

  toggleSelection(id: string): void {
    const next = new Set(this.selection());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selection.set(next);
  }

  selectAllVisible(): void {
    if (this.allVisibleSelected()) {
      this.clearSelection();
      return;
    }
    this.selection.set(new Set(this.items().map((item) => item.id)));
  }

  clearSelection(): void {
    this.selection.set(new Set());
  }

  resetFilters(): void {
    this.kindFilter.set('all');
    this.sourceFilter.set(new Set());
  }
}
