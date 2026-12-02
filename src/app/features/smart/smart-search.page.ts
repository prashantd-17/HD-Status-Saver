import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import type { MediaItem } from '../../core/models/media.model';
import { HistoryService } from '../../core/services/history.service';
import { MediaStore } from '../../core/services/media-store';
import { PreviewService } from '../../core/services/preview.service';
import { StatusStore } from '../../core/services/status-store';
import { OcrTextStore } from '../../core/smart/ocr-text.store';
import {
  DEFAULT_FILTERS,
  displayName,
  hasActiveFilters,
  runSearch,
  type MatchField,
  type SearchFilters,
  type SearchKind,
  type SearchSort,
  type SearchSource,
} from '../../core/smart/search-index';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { MediaTile } from '../../shared/ui/media-tile/media-tile';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';
import { Segmented, type SegmentOption } from '../../shared/ui/segmented/segmented';

const MATCH_KEYS: Record<MatchField, TranslationKey> = {
  name: 'search.match.name',
  ocr: 'search.match.ocr',
  tags: 'search.match.tags',
  collection: 'search.match.collection',
  type: 'search.match.type',
  date: 'search.match.date',
  size: 'search.match.size',
};

/**
 * Smart Search — over real files only.
 *
 * It searches the Library and the current status scan by file name, type, date, size,
 * tags, collection and any OCR text the user has already extracted. Every result can
 * say which field matched. There is no image-understanding model in this app, so the
 * screen says exactly that instead of pretending to recognise photo content.
 */
@Component({
  selector: 'hds-smart-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, SearchField, Segmented, MediaTile, Button, AppIcon],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('tool.search.name')" [subtitle]="i18n.t('search.subtitle')" />

      <p class="smart__note">{{ i18n.t('search.honestNote') }}</p>

      <hds-search-field
        [value]="query()"
        (valueChange)="setQuery($event)"
        [placeholder]="i18n.t('search.placeholder')"
        [clearLabel]="i18n.t('common.clear')"
      />

      <hds-segmented
        [options]="kindOptions()"
        [value]="kind()"
        (valueChange)="setKind($event)"
        [label]="i18n.t('library.filter.kind')"
      />
      <hds-segmented
        [options]="sourceOptions()"
        [value]="source()"
        (valueChange)="setSource($event)"
        [label]="i18n.t('search.sourceLabel')"
      />

      <div class="search__filters" role="group" [attr.aria-label]="i18n.t('library.filterTitle')">
        <button
          type="button"
          class="search__chip"
          [class.is-on]="favouritesOnly()"
          [attr.aria-pressed]="favouritesOnly()"
          (click)="favouritesOnly.set(!favouritesOnly())"
        >
          <hds-icon name="favorite" [size]="14" />
          <span>{{ i18n.t('common.favorites') }}</span>
        </button>
        <button
          type="button"
          class="search__chip"
          [class.is-on]="recentOnly()"
          [attr.aria-pressed]="recentOnly()"
          (click)="recentOnly.set(!recentOnly())"
        >
          <hds-icon name="refresh" [size]="14" />
          <span>{{ i18n.t('search.recent7') }}</span>
        </button>
        <label class="search__select">
          <span>{{ i18n.t('search.collectionLabel') }}</span>
          <select [value]="collectionId() ?? ''" (change)="setCollection($event)">
            <option value="">{{ i18n.t('common.all') }}</option>
            @for (collection of media.collections(); track collection.id) {
              <option [value]="collection.id">{{ collectionName(collection) }}</option>
            }
          </select>
        </label>
        <label class="search__select">
          <span>{{ i18n.t('library.sortTitle') }}</span>
          <select [value]="sort()" (change)="setSort($event)">
            <option value="relevance">{{ i18n.t('search.sort.relevance') }}</option>
            <option value="newest">{{ i18n.t('library.sort.newest') }}</option>
            <option value="largest">{{ i18n.t('library.sort.largest') }}</option>
            <option value="name">{{ i18n.t('library.sort.name') }}</option>
          </select>
        </label>
        @if (filtersActive()) {
          <hds-button variant="ghost" size="sm" icon="close" (pressed)="clearFilters()">
            {{ i18n.t('search.clearFilters') }}
          </hds-button>
        }
      </div>

      @if (!query() && history.searchTerms().length) {
        <section class="smart__section">
          <h2 class="smart__heading">{{ i18n.t('search.historyTitle') }}</h2>
          <div class="search__history">
            @for (term of history.searchTerms(); track term) {
              <button type="button" class="search__chip" (click)="setQuery(term)">
                <hds-icon name="refresh" [size]="14" />
                <span>{{ term }}</span>
              </button>
            }
            <hds-button variant="ghost" size="sm" (pressed)="history.clearSearchHistory()">
              {{ i18n.t('common.clear') }}
            </hds-button>
          </div>
        </section>
      }

      <p class="search__count" role="status">
        {{ i18n.t('search.results', { count: hits().length }) }}
        @if (ocr.count()) {
          <span> · {{ i18n.t('search.ocrIndexed', { count: ocr.count() }) }}</span>
        }
      </p>

      @if (hits().length) {
        <div class="search__grid">
          @for (hit of hits(); track hit.item.id) {
            <div class="search__result">
              <hds-media-tile
                [item]="hit.item"
                [saved]="media.isSavedMedia(hit.item)"
                [favourite]="media.isFavourite(hit.item.id)"
                (open)="open(hit.item)"
              />
              <p class="search__name">{{ nameOf(hit.item) }}</p>
              @if (hit.matched.length) {
                <p class="search__why">
                  @for (field of hit.matched; track field) {
                    <span class="search__tag">{{ i18n.t(matchKey(field)) }}</span>
                  }
                </p>
              }
            </div>
          }
        </div>
      } @else {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="search" [size]="26" /></span>
          <h2>{{ i18n.t('search.emptyTitle') }}</h2>
          <p>{{ i18n.t('search.emptyBody') }}</p>
          @if (filtersActive()) {
            <hds-button variant="secondary" (pressed)="clearFilters()">
              {{ i18n.t('search.clearFilters') }}
            </hds-button>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .search__filters,
      .search__history {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-2);
        align-items: center;
        margin-block: var(--sp-3);
      }
      .search__chip {
        display: inline-flex;
        align-items: center;
        gap: var(--sp-1);
        min-block-size: var(--touch-min);
        padding-inline: var(--sp-3);
        border: 1px solid var(--c-border);
        border-radius: var(--r-pill);
        background: var(--c-surface);
        color: var(--c-text);
        font: inherit;
        cursor: pointer;
      }
      .search__chip.is-on {
        background: var(--c-primary-soft);
        color: var(--c-on-primary-soft);
        border-color: transparent;
      }
      .search__select {
        display: inline-flex;
        align-items: center;
        gap: var(--sp-2);
        font-size: var(--fs-sm);
        color: var(--c-text-secondary);
      }
      .search__select select {
        min-block-size: var(--touch-min);
        border: 1px solid var(--c-border-control);
        border-radius: var(--r-sm);
        background: var(--c-surface);
        color: var(--c-text);
        font: inherit;
        padding-inline: var(--sp-2);
        max-inline-size: 11rem;
      }
      .search__count {
        color: var(--c-text-secondary);
        font-size: var(--fs-sm);
      }
      .search__grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--sp-2);
      }
      @media (min-width: 600px) {
        .search__grid {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
      }
      @media (min-width: 1024px) {
        .search__grid {
          grid-template-columns: repeat(6, minmax(0, 1fr));
        }
      }
      .search__name {
        margin: var(--sp-1) 0 0;
        font-size: var(--fs-xs);
        color: var(--c-text-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .search__why {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-1);
        margin: var(--sp-1) 0 0;
      }
      .search__tag {
        font-size: var(--fs-micro);
        background: var(--c-accent-soft);
        color: var(--c-on-accent);
        border-radius: var(--r-pill);
        padding: 0.1rem 0.45rem;
      }
    `,
  ],
})
export class SmartSearchPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  protected readonly history = inject(HistoryService);
  protected readonly ocr = inject(OcrTextStore);
  private readonly statuses = inject(StatusStore);
  private readonly preview = inject(PreviewService);

  protected readonly query = signal('');
  protected readonly kind = signal<SearchKind>('all');
  protected readonly source = signal<SearchSource>('all');
  protected readonly sort = signal<SearchSort>('relevance');
  protected readonly favouritesOnly = signal(false);
  protected readonly recentOnly = signal(false);
  protected readonly collectionId = signal<string | null>(null);

  protected readonly kindOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'all', label: this.i18n.t('common.all') },
    { value: 'image', label: this.i18n.t('common.images') },
    { value: 'video', label: this.i18n.t('common.videos') },
  ]);

  protected readonly sourceOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'all', label: this.i18n.t('common.all') },
    { value: 'library', label: this.i18n.t('nav.library') },
    { value: 'statuses', label: this.i18n.t('nav.statuses') },
  ]);

  /** Library + current status scan, de-duplicated by id. Status items are real files too. */
  private readonly pool = computed<readonly MediaItem[]>(() => {
    const byId = new Map<string, MediaItem>();
    for (const item of this.media.libraryItems()) byId.set(item.id, item);
    for (const item of this.statuses.items()) if (!byId.has(item.id)) byId.set(item.id, item);
    return [...byId.values()];
  });

  protected readonly filters = computed<SearchFilters>(() => ({
    ...DEFAULT_FILTERS,
    text: this.query(),
    kind: this.kind(),
    source: this.source(),
    favouritesOnly: this.favouritesOnly(),
    collectionId: this.collectionId(),
    sinceDays: this.recentOnly() ? 7 : null,
    sort: this.sort(),
  }));

  protected readonly hits = computed(() =>
    runSearch(this.pool(), this.filters(), {
      favourites: new Set(this.media.favouriteItems().map((item) => item.id)),
      collectionNames: new Map(
        this.media.collections().map((collection) => [collection.id, this.collectionName(collection)]),
      ),
      ocrText: new Map(
        [...this.ocr.byId().entries()].map(([id, entry]) => [id, entry.text] as const),
      ),
      nowMs: Date.now(),
    }),
  );

  protected readonly filtersActive = computed(
    () => hasActiveFilters(this.filters()) || this.recentOnly(),
  );

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected setKind(value: string): void {
    this.kind.set(value as SearchKind);
  }

  protected setSource(value: string): void {
    this.source.set(value as SearchSource);
  }

  protected setSort(event: Event): void {
    this.sort.set((event.target as HTMLSelectElement).value as SearchSort);
  }

  protected setCollection(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.collectionId.set(value || null);
  }

  protected clearFilters(): void {
    this.kind.set('all');
    this.source.set('all');
    this.favouritesOnly.set(false);
    this.recentOnly.set(false);
    this.collectionId.set(null);
  }

  protected matchKey(field: MatchField): TranslationKey {
    return MATCH_KEYS[field];
  }

  protected nameOf(item: MediaItem): string {
    return displayName(item);
  }

  protected collectionName(collection: { name?: string; nameKey?: TranslationKey }): string {
    return collection.name ?? (collection.nameKey ? this.i18n.t(collection.nameKey) : collection.name ?? '');
  }

  protected open(item: MediaItem): void {
    const term = this.query().trim();
    if (term) this.history.rememberSearch(term);
    this.history.rememberView(item.id);
    this.preview.open(item, this.hits().map((hit) => hit.item.id));
  }
}
