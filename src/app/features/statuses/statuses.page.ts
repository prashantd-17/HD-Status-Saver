import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import type { MediaItem } from '../../core/models/media.model';
import { PreviewService } from '../../core/services/preview.service';
import { MediaStore } from '../../core/services/media-store';
import { SaveService } from '../../core/services/save.service';
import { StatusStore, type StatusState, type StatusTab } from '../../core/services/status-store';
import { TranslationService } from '../../i18n/translation.service';
import type { IconName } from '../../shared/icons';
import type { TranslationKey } from '../../i18n/translations/en';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { IconButton } from '../../shared/ui/icon-button/icon-button';
import { MediaTile } from '../../shared/ui/media-tile/media-tile';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';
import { Segmented, type SegmentOption } from '../../shared/ui/segmented/segmented';
import { SelectionBar } from '../../shared/ui/selection-bar/selection-bar';
import { Sheet } from '../../shared/ui/sheet/sheet';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StateView } from '../../shared/ui/state-view/state-view';

interface EmptyConfig {
  readonly icon: IconName;
  readonly title: TranslationKey;
  readonly body: TranslationKey;
  readonly action: TranslationKey;
  readonly actionKind: 'scan' | 'grant' | 'clearSearch' | 'switchImages' | 'switchVideos';
}

const DEMO_STATES: readonly { state: StatusState; key: TranslationKey }[] = [
  { state: 'ready', key: 'statuses.state.ready' },
  { state: 'loading', key: 'statuses.state.loading' },
  { state: 'empty', key: 'statuses.state.empty' },
  { state: 'permission', key: 'statuses.state.permission' },
  { state: 'error', key: 'statuses.state.error' },
];

/**
 * Statuses — the core browsing surface. Every state the real scanner will produce is
 * designed and reviewable here (ready, loading, empty, permission, error) via the
 * "Preview UI states" sheet, and selection/bulk-save works exactly as it will ship.
 */
@Component({
  selector: 'app-statuses-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppIcon,
    IconButton,
    MediaTile,
    PageHeader,
    SearchField,
    Segmented,
    SelectionBar,
    Sheet,
    Skeleton,
    StateView,
  ],
  templateUrl: './statuses.page.html',
  styleUrl: './statuses.page.scss',
})
export class StatusesPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly statuses = inject(StatusStore);
  protected readonly save = inject(SaveService);
  protected readonly media = inject(MediaStore);
  private readonly preview = inject(PreviewService);

  protected readonly demoOpen = signal(false);
  protected readonly demoStates = DEMO_STATES;
  protected readonly saving = computed(() => this.save.activeCount() > 0);

  protected readonly subtitle = computed(() =>
    this.statuses.state() === 'ready'
      ? this.i18n.t('statuses.subtitle', { count: this.statuses.items().length })
      : this.i18n.t('statuses.subtitleEmpty'),
  );

  protected readonly tabOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'all', label: this.i18n.t('statuses.tab.all'), count: this.statuses.items().length },
    { value: 'images', label: this.i18n.t('statuses.tab.images'), count: this.statuses.imageCount() },
    { value: 'videos', label: this.i18n.t('statuses.tab.videos'), count: this.statuses.videoCount() },
  ]);

  protected readonly skeletons = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  protected readonly emptyConfig = computed<EmptyConfig>(() => {
    if (this.statuses.query().trim()) {
      return {
        icon: 'search',
        title: 'library.empty.searchTitle',
        body: 'library.empty.searchBody',
        action: 'common.clear',
        actionKind: 'clearSearch',
      };
    }
    if (this.statuses.tab() === 'images') {
      return {
        icon: 'image',
        title: 'statuses.empty.imagesTitle',
        body: 'statuses.empty.imagesBody',
        action: 'statuses.tab.videos',
        actionKind: 'switchVideos',
      };
    }
    if (this.statuses.tab() === 'videos') {
      return {
        icon: 'video',
        title: 'statuses.empty.videosTitle',
        body: 'statuses.empty.videosBody',
        action: 'statuses.tab.images',
        actionKind: 'switchImages',
      };
    }
    return {
      icon: 'statuses',
      title: 'statuses.empty.title',
      body: 'statuses.empty.body',
      action: 'common.refresh',
      actionKind: 'scan',
    };
  });

  protected onTab(value: string): void {
    this.statuses.setTab(value as StatusTab);
  }

  protected onSearch(value: string): void {
    this.statuses.setQuery(value);
  }

  protected openItem(item: MediaItem): void {
    if (this.statuses.isSelecting()) {
      this.statuses.toggleSelection(item.id);
      return;
    }
    this.preview.open(item, this.statuses.visibleItems().map((entry) => entry.id));
  }

  protected runEmptyAction(): void {
    const config = this.emptyConfig();
    switch (config.actionKind) {
      case 'clearSearch':
        this.statuses.setQuery('');
        return;
      case 'grant':
        this.statuses.grantMockPermission();
        return;
      case 'switchImages':
        this.statuses.setTab('images');
        return;
      case 'switchVideos':
        this.statuses.setTab('videos');
        return;
      default:
        this.statuses.scan();
    }
  }

  protected chooseDemoState(state: StatusState): void {
    this.statuses.setDemoState(state);
    this.demoOpen.set(false);
  }

  protected async saveSelected(): Promise<void> {
    const selected = this.statuses
      .items()
      .filter((item) => this.statuses.selection().has(item.id));
    if (!selected.length) return;
    await this.save.save(selected);
    this.statuses.clearSelection();
  }

  protected grantAccess(): void {
    this.statuses.grantMockPermission();
  }
}
