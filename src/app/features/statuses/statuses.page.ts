import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { toEngineError } from '../../core/engine/engine-error';
import type { MediaItem } from '../../core/models/media.model';
import { errorKeyFor } from '../../core/native/error-keys';
import { FolderAccessService } from '../../core/services/folder-access.service';
import { MediaStore } from '../../core/services/media-store';
import { PreviewService } from '../../core/services/preview.service';
import { SaveService } from '../../core/services/save.service';
import { StatusStore, type StatusTab } from '../../core/services/status-store';
import { ToastService } from '../../core/services/toast.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { TranslationService } from '../../i18n/translation.service';
import type { IconName } from '../../shared/icons';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { Button } from '../../shared/ui/button/button';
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
  readonly actionIcon: IconName;
  readonly actionKind: 'scan' | 'request' | 'import' | 'whatsapp' | 'clearSearch' | 'switchImages' | 'switchVideos';
}

/**
 * Statuses — the real gallery.
 *
 * Every item listed here is a file the user authorised the app to read. The screen has
 * one job: make the current authority obvious (chosen folder, revoked access, unsupported
 * files) and give the one action that fixes it. Nothing is shown that the app cannot
 * actually open.
 */
@Component({
  selector: 'app-statuses-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppIcon,
    Button,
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
  protected readonly folder = inject(FolderAccessService);
  private readonly preview = inject(PreviewService);
  private readonly toast = inject(ToastService);

  protected readonly instructionsOpen = signal(false);
  protected readonly saving = computed(() => this.save.activeCount() > 0);
  protected readonly isNative = this.folder.isNative;

  protected readonly subtitle = computed(() => {
    const state = this.statuses.state();
    if (state === 'ready') {
      return this.i18n.t('statuses.subtitle', { count: this.statuses.items().length });
    }
    if (state === 'permission') return this.i18n.t('statuses.folder.none');
    return this.i18n.t('statuses.subtitleEmpty');
  });

  protected readonly folderLine = computed<TranslationKey>(() => {
    if (!this.isNative) return 'statuses.folder.demo';
    const access = this.statuses.folderAccess();
    if (this.folder.state() === 'granted') {
      if (access.folderType === 'business') return 'statuses.folder.business';
      return this.statuses.importedCount() > 0 && !access.uri
        ? 'statuses.folder.import'
        : 'statuses.folder.whatsapp';
    }
    if (this.folder.state() === 'lost') return 'statuses.folder.lost';
    return 'statuses.folder.none';
  });

  protected readonly folderHealthy = computed(() => this.folder.state() === 'granted' || !this.isNative);

  protected readonly tabOptions = computed<readonly SegmentOption[]>(() => [
    { value: 'all', label: this.i18n.t('statuses.tab.all'), count: this.statuses.items().length },
    { value: 'images', label: this.i18n.t('statuses.tab.images'), count: this.statuses.imageCount() },
    { value: 'videos', label: this.i18n.t('statuses.tab.videos'), count: this.statuses.videoCount() },
  ]);

  protected readonly skeletons = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  /** Codes are translated, never shown raw. */
  protected readonly errorMessage = computed(() => {
    const key = errorKeyFor(this.statuses.errorCode() ?? this.folder.errorCode());
    return key ? this.i18n.t(key) : this.i18n.t('statuses.error.body');
  });

  protected readonly scanNotes = computed<readonly { key: TranslationKey; count: number }[]>(() => {
    const notes: { key: TranslationKey; count: number }[] = [];
    if (this.statuses.skippedFiles() > 0) {
      notes.push({ key: 'statuses.skipped', count: this.statuses.skippedFiles() });
    }
    if (this.statuses.unreadableFiles() > 0) {
      notes.push({ key: 'statuses.unreadable', count: this.statuses.unreadableFiles() });
    }
    if (this.statuses.importedCount() > 0) {
      notes.push({ key: 'statuses.imported', count: this.statuses.importedCount() });
    }
    return notes;
  });

  protected readonly emptyConfig = computed<EmptyConfig>(() => {
    if (this.statuses.query().trim()) {
      return {
        icon: 'search',
        title: 'library.empty.searchTitle',
        body: 'library.empty.searchBody',
        action: 'common.clear',
        actionIcon: 'close',
        actionKind: 'clearSearch',
      };
    }
    if (this.statuses.tab() === 'images') {
      return {
        icon: 'image',
        title: 'statuses.empty.imagesTitle',
        body: 'statuses.empty.imagesBody',
        action: 'statuses.tab.videos',
        actionIcon: 'video',
        actionKind: 'switchVideos',
      };
    }
    if (this.statuses.tab() === 'videos') {
      return {
        icon: 'video',
        title: 'statuses.empty.videosTitle',
        body: 'statuses.empty.videosBody',
        action: 'statuses.tab.images',
        actionIcon: 'image',
        actionKind: 'switchImages',
      };
    }
    return {
      icon: 'statuses',
      title: 'statuses.empty.title',
      body: 'statuses.empty.body',
      action: 'statuses.empty.openWhatsApp',
      actionIcon: 'forward',
      actionKind: 'whatsapp',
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

  protected async runEmptyAction(): Promise<void> {
    switch (this.emptyConfig().actionKind) {
      case 'clearSearch':
        this.statuses.setQuery('');
        return;
      case 'request':
        await this.requestAccess();
        return;
      case 'import':
        await this.importFiles();
        return;
      case 'switchImages':
        this.statuses.setTab('images');
        return;
      case 'switchVideos':
        this.statuses.setTab('videos');
        return;
      default:
        await this.openWhatsApp();
    }
  }

  protected async requestAccess(): Promise<void> {
    await this.statuses.requestAccess('whatsapp');
    if (this.folder.state() === 'granted') {
      this.toast.show('toast.permissionGranted');
      return;
    }
    if (this.folder.state() === 'error') {
      const key = errorKeyFor(this.folder.errorCode());
      this.toast.show(key ?? 'toast.permissionDenied', { tone: 'error' });
    }
  }

  protected async requestBusinessAccess(): Promise<void> {
    await this.statuses.requestAccess('business');
    if (this.folder.state() === 'granted') this.toast.show('toast.permissionGranted');
  }

  protected async importFiles(): Promise<void> {
    const count = await this.statuses.importFiles();
    this.instructionsOpen.set(false);
    if (count > 0) this.toast.show('toast.imported', { params: { count } });
  }

  protected async openWhatsApp(): Promise<void> {
    await this.statuses.openWhatsApp('whatsapp');
  }

  protected async saveSelected(): Promise<void> {
    const selected = this.statuses.items().filter((item) => this.statuses.selection().has(item.id));
    if (!selected.length) return;
    await this.save.save(selected);
    this.statuses.clearSelection();
  }

  protected handleFailure(error: unknown): void {
    const key = errorKeyFor(toEngineError(error).code);
    this.toast.show(key ?? 'toast.saveFailed', { tone: 'error' });
  }
}
