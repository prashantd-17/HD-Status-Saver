import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import type { CollectionWithCount, MediaItem, MediaSource } from '../../core/models/media.model';
import { LibraryViewStore, type LibrarySort, type LibraryTab } from '../../core/services/library-view.store';
import { MediaStore } from '../../core/services/media-store';
import { PreviewService } from '../../core/services/preview.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import type { IconName } from '../../shared/icons';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { IconButton } from '../../shared/ui/icon-button/icon-button';
import { MediaTile } from '../../shared/ui/media-tile/media-tile';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';
import { Segmented, type SegmentOption } from '../../shared/ui/segmented/segmented';
import { SelectionBar } from '../../shared/ui/selection-bar/selection-bar';
import { Sheet } from '../../shared/ui/sheet/sheet';
import { StateView } from '../../shared/ui/state-view/state-view';

interface SortOption {
  readonly value: LibrarySort;
  readonly label: TranslationKey;
}

interface EmptyConfig {
  readonly title: TranslationKey;
  readonly body: TranslationKey;
  readonly icon: IconName;
}

const SORT_OPTIONS: readonly SortOption[] = [
  { value: 'newest', label: 'library.sort.newest' },
  { value: 'oldest', label: 'library.sort.oldest' },
  { value: 'largest', label: 'library.sort.largest' },
  { value: 'smallest', label: 'library.sort.smallest' },
];

const SOURCES: readonly { value: MediaSource; label: TranslationKey }[] = [
  { value: 'status', label: 'library.filter.status' },
  { value: 'download', label: 'library.filter.downloads' },
  { value: 'editor', label: 'library.filter.created' },
];

/**
 * Library — everything the user has saved.
 * Browsing state (tab, sort, filters, search, selection) lives in `LibraryViewStore`, so
 * opening a preview and coming back never loses place. Bulk actions are real: favourites,
 * collections and deletion mutate the store immediately.
 */
@Component({
  selector: 'app-library-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppIcon,
    Button,
    Dialog,
    IconButton,
    MediaTile,
    PageHeader,
    SearchField,
    Segmented,
    SelectionBar,
    Sheet,
    StateView,
  ],
  templateUrl: './library.page.html',
  styleUrl: './library.page.scss',
})
export class LibraryPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  protected readonly view = inject(LibraryViewStore);
  private readonly preview = inject(PreviewService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly sortOptions = SORT_OPTIONS;
  protected readonly sources = SOURCES;

  protected readonly sortOpen = signal(false);
  protected readonly filterOpen = signal(false);
  protected readonly collectionsOpen = signal(false);
  protected readonly deletedOpen = signal(false);
  protected readonly newCollectionOpen = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly deleteSheetOpen = signal(false);
  protected readonly historyDeleteOpen = signal(false);
  protected readonly fileDeleteOpen = signal(false);
  protected readonly removing = signal(false);
  protected readonly newCollectionName = signal('');

  protected readonly tabOptions = computed<readonly SegmentOption[]>(() => {
    const library = this.media.libraryItems();
    return [
      { value: 'all', label: this.i18n.t('library.tab.all'), count: library.length },
      {
        value: 'images',
        label: this.i18n.t('library.tab.images'),
        count: library.filter((item) => item.kind === 'image').length,
      },
      {
        value: 'videos',
        label: this.i18n.t('library.tab.videos'),
        count: library.filter((item) => item.kind === 'video').length,
      },
      {
        value: 'favorites',
        label: this.i18n.t('library.tab.favorites'),
        count: this.media.favouriteItems().length,
      },
    ];
  });

  protected readonly subtitle = computed(() =>
    this.i18n.t('library.subtitle', {
      count: this.media.libraryItems().length,
      size: this.i18n.formatBytes(this.media.totalBytes()),
    }),
  );

  protected readonly resultsLabel = computed(() =>
    this.i18n.t('library.resultsCount', { count: this.view.items().length }),
  );

  protected readonly collections = computed<readonly CollectionWithCount[]>(() =>
    this.media.collections(),
  );

  protected readonly deletedCount = computed(() => this.media.deletedItems().length);

  protected readonly sortLabel = computed(
    () => this.sortOptions.find((option) => option.value === this.view.sort())?.label,
  );

  protected readonly activeFilterCount = computed(() => {
    const kind = this.view.kindFilter() !== 'all' ? 1 : 0;
    return kind + this.view.sourceFilter().size;
  });

  protected readonly emptyConfig = computed<EmptyConfig>(() => {
    if (this.view.query().trim()) {
      return {
        title: 'library.empty.searchTitle',
        body: 'library.empty.searchBody',
        icon: 'search',
      };
    }
    if (this.view.filtersActive()) {
      return {
        title: 'library.empty.searchTitle',
        body: 'library.empty.searchBody',
        icon: 'filter',
      };
    }
    switch (this.view.tab()) {
      case 'images':
        return {
          title: 'library.empty.imagesTitle',
          body: 'library.empty.imagesBody',
          icon: 'image',
        };
      case 'videos':
        return {
          title: 'library.empty.videosTitle',
          body: 'library.empty.videosBody',
          icon: 'video',
        };
      case 'favorites':
        return {
          title: 'library.empty.favoritesTitle',
          body: 'library.empty.favoritesBody',
          icon: 'favorite',
        };
      default:
        return { title: 'library.empty.allTitle', body: 'library.empty.allBody', icon: 'library' };
    }
  });

  /* ── Browsing ───────────────────────────────────────────────────────── */
  protected setTab(value: string): void {
    this.view.setTab(value as LibraryTab);
  }

  protected setQuery(value: string): void {
    this.view.setQuery(value);
  }

  protected setSort(sort: LibrarySort): void {
    this.view.sort.set(sort);
    this.sortOpen.set(false);
  }

  protected toggleView(): void {
    this.view.view.update((mode) => (mode === 'grid' ? 'list' : 'grid'));
  }

  protected toggleKind(kind: 'all' | 'image' | 'video'): void {
    this.view.kindFilter.update((current) => (current === kind ? 'all' : kind));
  }

  protected toggleSource(source: MediaSource): void {
    this.view.sourceFilter.update((current) => {
      const next = new Set(current);
      if (next.has(source)) next.delete(source);
      else next.add(source);
      return next;
    });
  }

  protected sourceActive(source: MediaSource): boolean {
    return this.view.sourceFilter().has(source);
  }

  protected applyFilters(): void {
    this.filterOpen.set(false);
  }

  protected resetFilters(): void {
    this.view.resetFilters();
  }

  /* ── Item actions ───────────────────────────────────────────────────── */
  protected openVault(): void {
    void this.router.navigate(['/smart/vault']);
  }

  protected openItem(item: MediaItem): void {
    if (this.view.isSelecting()) {
      this.view.toggleSelection(item.id);
      return;
    }
    this.preview.open(item, this.view.items().map((entry) => entry.id));
  }

  protected toggleFavourite(item: MediaItem): void {
    const now = this.media.toggleFavourite(item.nativeId ?? item.id);
    this.toast.show(now ? 'toast.favoriteAdded' : 'toast.favoriteRemoved');
  }

  protected relativeDate(item: MediaItem): string {
    return this.i18n.relativeTime(new Date(item.availableAt));
  }

  /* ── Bulk actions ───────────────────────────────────────────────────── */
  protected addSelectedTo(collectionId: string): void {
    const ids = [...this.view.selection()];
    if (!ids.length) return;
    const collection = this.media.collections().find((entry) => entry.id === collectionId);
    this.media.addToCollection(ids, collectionId);
    this.collectionsOpen.set(false);
    this.view.clearSelection();
    if (collection) {
      this.toast.show('library.collectionAdded', {
        params: { count: ids.length, name: this.collectionName(collection) },
      });
    }
  }

  protected confirmDelete(): void {
    const ids = [...this.view.selection()];
    this.deleteOpen.set(false);
    if (!ids.length) return;
    this.media.moveToDeleted(ids);
    this.view.clearSelection();
    this.toast.show('toast.deleted');
  }

  /**
   * Deletion is offered as two distinct choices on Android: forget the item here, or
   * delete the saved file from the gallery. The wording makes the consequence explicit
   * before anything happens.
   */
  protected requestDelete(): void {
    if (!this.view.selectedCount()) return;
    if (this.media.isNative) {
      this.deleteSheetOpen.set(true);
      return;
    }
    this.deleteOpen.set(true);
  }

  protected async removeSelectedFromHistory(): Promise<void> {
    const items = this.selectedItems();
    if (!items.length) return;
    this.historyDeleteOpen.set(false);
    this.removing.set(true);
    try {
      const result = await this.media.removeDownloads(items, false);
      this.view.clearSelection();
      this.toast.show('toast.removedFromHistory', { params: { count: result.removed } });
    } finally {
      this.removing.set(false);
    }
  }

  protected async deleteSelectedFiles(): Promise<void> {
    const items = this.selectedItems();
    if (!items.length) return;
    this.fileDeleteOpen.set(false);
    this.removing.set(true);
    try {
      const result = await this.media.removeDownloads(items, true);
      this.view.clearSelection();
      this.toast.show('toast.filesDeleted', { params: { count: result.deletedFiles } });
    } finally {
      this.removing.set(false);
    }
  }

  private selectedItems(): readonly MediaItem[] {
    const ids = this.view.selection();
    return this.media.libraryItems().filter((item) => ids.has(item.id));
  }

  /* ── Collections ────────────────────────────────────────────────────── */
  protected collectionName(collection: CollectionWithCount): string {
    return collection.nameKey ? this.i18n.t(collection.nameKey) : (collection.name ?? '');
  }

  protected openNewCollection(): void {
    this.newCollectionName.set('');
    this.newCollectionOpen.set(true);
  }

  protected onCollectionName(event: Event): void {
    this.newCollectionName.set((event.target as HTMLInputElement).value);
  }

  protected createCollection(): void {
    const name = this.newCollectionName().trim();
    if (!name) return;
    const cover = this.view.items()[0]?.src ?? this.media.libraryItems()[0]?.src ?? '';
    this.media.createCollection(name, cover);
    this.newCollectionOpen.set(false);
    this.toast.show('toast.collectionCreated');
  }

  protected handleEmptyAction(): void {
    if (this.view.filtersActive()) {
      this.view.resetFilters();
      return;
    }
    if (this.view.query()) {
      this.view.setQuery('');
      return;
    }
    void this.router.navigate(['/statuses']);
  }

  protected restoreAll(): void {
    const ids = this.media.deletedItems().map((item) => item.id);
    if (!ids.length) return;
    this.media.restore(ids);
    this.deletedOpen.set(false);
    this.toast.show('toast.restored');
  }

  protected restore(item: MediaItem): void {
    this.media.restore([item.id]);
    this.toast.show('toast.restored');
  }
}
