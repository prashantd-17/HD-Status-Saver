import { Injectable, computed, inject, signal } from '@angular/core';

import { MEDIA_ITEMS } from '../data/media.data';
import { statusToMediaItem } from '../engine/media-mapper';
import { MEDIA_ENGINE } from '../engine/media-engine';
import { toEngineError } from '../engine/engine-error';
import type { MediaItem } from '../models/media.model';
import type { StatusMediaDto } from '../native/status-saver.types';
import { matchesQuery } from '../utils/media-search';
import { TranslationService } from '../../i18n/translation.service';
import { FolderAccessService } from './folder-access.service';
import { ToastService } from './toast.service';

export type StatusState = 'loading' | 'ready' | 'empty' | 'permission' | 'error';
export type StatusTab = 'all' | 'images' | 'videos';

/**
 * The status gallery.
 *
 * Every list here comes from the user-authorised folder — there is no sample data in the
 * native build. States are explicit because each one has a different remedy: no folder
 * chosen (ask for access), grant revoked (ask again), folder empty (view a status in
 * WhatsApp first), scan failed (retry).
 */
@Injectable({ providedIn: 'root' })
export class StatusStore {
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly folder = inject(FolderAccessService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  private readonly statusItems = signal<readonly MediaItem[]>([]);
  private readonly dtos = new Map<string, StatusMediaDto>();
  private readonly thumbnailQueue = new Set<string>();
  private thumbnailsRunning = false;

  readonly state = signal<StatusState>('loading');
  readonly lastScan = signal<Date | null>(null);
  readonly tab = signal<StatusTab>('all');
  readonly query = signal('');
  readonly selection = signal<ReadonlySet<string>>(new Set());
  readonly scanned = signal(false);
  readonly skippedFiles = signal(0);
  readonly unreadableFiles = signal(0);
  readonly errorCode = signal<string | null>(null);

  readonly items = this.statusItems.asReadonly();
  readonly isNative = this.engine.isNative;
  readonly isScanning = computed(() => this.state() === 'loading');
  readonly selectedIds = computed(() => [...this.selection()]);
  readonly selectedCount = computed(() => this.selection().size);
  readonly isSelecting = computed(() => this.selection().size > 0);
  readonly folderState = this.folder.state;
  readonly folderAccess = this.folder.access;

  readonly imageCount = computed(() => this.statusItems().filter((item) => item.kind === 'image').length);
  readonly videoCount = computed(() => this.statusItems().filter((item) => item.kind === 'video').length);
  readonly importedCount = computed(
    () => this.statusItems().filter((item) => item.origin === 'import').length,
  );

  readonly visibleItems = computed(() => {
    const tab = this.tab();
    const query = this.query().trim().toLowerCase();
    return this.statusItems()
      .filter((item) =>
        tab === 'all' ? true : tab === 'images' ? item.kind === 'image' : item.kind === 'video',
      )
      .filter((item) => (query ? this.matches(item, query) : true));
  });

  readonly allVisibleSelected = computed(() => {
    const visible = this.visibleItems();
    return visible.length > 0 && visible.every((item) => this.selection().has(item.id));
  });

  constructor() {
    void this.bootstrap();
  }

  /** First load: check authority, then scan. Never blocks navigation. */
  async bootstrap(): Promise<void> {
    if (!this.engine.isNative) {
      this.loadDemoItems();
      return;
    }
    await this.folder.refresh();
    if (this.folder.state() === 'granted') {
      await this.scan(true);
      return;
    }
    this.state.set('permission');
    this.scanned.set(true);
  }

  async scan(initial = false): Promise<void> {
    if (!this.engine.isNative) {
      this.loadDemoItems();
      if (!initial) this.toast.show('toast.scanned', { tone: 'info' });
      return;
    }
    if (this.state() === 'loading') return;

    if (this.folder.state() !== 'granted') {
      const access = await this.folder.verify();
      if (!access.readable) {
        this.state.set('permission');
        this.scanned.set(true);
        return;
      }
    }

    this.state.set('loading');
    this.errorCode.set(null);
    try {
      const outcome = await this.engine.scan();
      this.dtos.clear();
      for (const dto of outcome.media) this.dtos.set(dto.id, dto);
      this.statusItems.set(outcome.media.map((dto) => statusToMediaItem(dto, this.engine)));
      this.selection.set(new Set());
      this.skippedFiles.set(outcome.skippedFiles);
      this.unreadableFiles.set(outcome.unreadableFiles);
      this.lastScan.set(new Date(outcome.scannedAt));
      this.scanned.set(true);
      this.state.set(this.statusItems().length ? 'ready' : 'empty');
      if (!initial) this.toast.show('toast.scanned', { tone: 'info' });
      this.scheduleThumbnails();
    } catch (error) {
      const failure = toEngineError(error);
      this.errorCode.set(failure.code);
      this.scanned.set(true);
      if (failure.code === 'NO_FOLDER_SELECTED' || failure.code === 'FOLDER_PERMISSION_LOST') {
        this.state.set('permission');
        return;
      }
      this.state.set('error');
    }
  }

  /** Asks the system picker for the status folder, then scans if it worked. */
  async requestAccess(preferred: 'whatsapp' | 'business' = 'whatsapp'): Promise<void> {
    const granted = await this.folder.request(preferred);
    if (granted) {
      await this.scan(true);
    } else if (this.folder.state() === 'error') {
      this.state.set('error');
    }
  }

  /** Fallback path: import individual files the picker can see. */
  async importFiles(): Promise<number> {
    try {
      const selection = await this.engine.selectFiles();
      if (!selection.items.length) return 0;
      await this.scan(true);
      return selection.items.length;
    } catch (error) {
      const failure = toEngineError(error);
      if (failure.code === 'PICKER_CANCELLED') return 0;
      this.errorCode.set(failure.code);
      this.toast.show('toast.importFailed', { tone: 'error' });
      return 0;
    }
  }

  async openWhatsApp(application: 'whatsapp' | 'business' = 'whatsapp'): Promise<void> {
    try {
      await this.engine.openWhatsApp(application);
    } catch {
      this.toast.show('toast.whatsappMissing', { tone: 'error' });
    }
  }

  setTab(tab: StatusTab): void {
    this.tab.set(tab);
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
    const visible = this.visibleItems();
    if (this.allVisibleSelected()) {
      const next = new Set(this.selection());
      for (const item of visible) next.delete(item.id);
      this.selection.set(next);
      return;
    }
    this.selection.set(new Set(visible.map((item) => item.id)));
  }

  clearSelection(): void {
    this.selection.set(new Set());
  }

  /** Native payload for a visible item — used by the download engine. */
  dtoFor(item: MediaItem): StatusMediaDto | undefined {
    return this.dtos.get(item.id);
  }

  private loadDemoItems(): void {
    const items = MEDIA_ITEMS.filter((item) => item.source === 'status').map((item) => ({
      ...item,
      previewSrc: item.src,
      origin: 'status' as const,
      fileName: `${item.id}.${item.kind === 'video' ? 'mp4' : 'webp'}`,
      mimeType: item.kind === 'video' ? 'video/mp4' : 'image/webp',
      sourceApplication: 'whatsapp' as const,
    }));
    this.statusItems.set(items);
    this.lastScan.set(new Date());
    this.scanned.set(true);
    this.state.set(items.length ? 'ready' : 'empty');
  }

  /** Thumbnails are generated natively, cached, and applied as they arrive. */
  private scheduleThumbnails(): void {
    for (const item of this.statusItems()) {
      if (!item.thumbnailSrc) this.thumbnailQueue.add(item.id);
    }
    if (this.thumbnailsRunning) return;
    this.thumbnailsRunning = true;
    void this.drainThumbnails();
  }

  private async drainThumbnails(): Promise<void> {
    const worker = async (): Promise<void> => {
      while (this.thumbnailQueue.size) {
        const id = this.thumbnailQueue.values().next().value as string | undefined;
        if (!id) return;
        this.thumbnailQueue.delete(id);
        const dto = this.dtos.get(id);
        if (!dto) continue;
        try {
          const url = await this.engine.thumbnail(dto);
          if (!url) continue;
          this.statusItems.update((items) =>
            items.map((item) =>
              item.id === id ? { ...item, src: url, thumbnailSrc: url } : item,
            ),
          );
        } catch {
          /* a missing thumbnail is not an error: the tile falls back to a glyph */
        }
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]);
    } finally {
      this.thumbnailsRunning = false;
      if (this.thumbnailQueue.size) {
        this.thumbnailsRunning = true;
        void this.drainThumbnails();
      }
    }
  }

  private matches(item: MediaItem, query: string): boolean {
    const typeLabel = this.i18n.t(item.kind === 'image' ? 'meta.image' : 'meta.video');
    return matchesQuery(item, query, typeLabel);
  }
}
