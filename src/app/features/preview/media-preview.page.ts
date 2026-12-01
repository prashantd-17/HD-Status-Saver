import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

import { APP_BRAND } from '../../core/constants';
import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import { toEngineError } from '../../core/engine/engine-error';
import type { CollectionWithCount, MediaItem } from '../../core/models/media.model';
import { errorKeyFor } from '../../core/native/error-keys';
import { MediaStore } from '../../core/services/media-store';
import { SaveService } from '../../core/services/save.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { Sheet } from '../../shared/ui/sheet/sheet';

interface DetailRow {
  readonly label: TranslationKey;
  readonly value: string;
}

/**
 * Immersive media preview.
 *
 * - Images and videos are streamed from their original content URI: the file is not
 *   re-encoded, re-compressed or copied into memory.
 * - Video plays in the WebView's own player. If the device cannot decode the file, the
 *   preview says so and offers the system player instead of failing silently.
 * - Deleting distinguishes "forget this in the app" from "delete the saved file". The
 *   original WhatsApp status is never touched by either.
 */
@Component({
  selector: 'app-media-preview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, Dialog, Sheet],
  templateUrl: './media-preview.page.html',
  styleUrl: './media-preview.page.scss',
  host: {
    '(window:keydown)': 'onKeydown($event)',
  },
})
export class MediaPreviewPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  protected readonly save = inject(SaveService);
  protected readonly engine = inject(MEDIA_ENGINE);
  private readonly toast = inject(ToastService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Bound from the route via `withComponentInputBinding()`. */
  readonly itemId = input.required<string>();

  protected readonly detailsOpen = signal(false);
  protected readonly optionsOpen = signal(false);
  protected readonly collectionsOpen = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly historyDeleteOpen = signal(false);
  protected readonly fileDeleteOpen = signal(false);
  protected readonly playing = signal(false);
  protected readonly elapsed = signal(0);
  protected readonly shared = signal(false);
  protected readonly videoError = signal(false);
  protected readonly videoDuration = signal<number | null>(null);

  private timer: ReturnType<typeof setInterval> | undefined;

  /** Ids captured when the preview was opened (router state), else the whole library. */
  private readonly contextIds = signal<readonly string[]>(this.readContext());

  protected readonly item = computed<MediaItem | undefined>(() => this.media.item(this.itemId()));
  protected readonly isVideo = computed(() => this.item()?.kind === 'video');
  protected readonly isNative = this.engine.isNative;
  protected readonly isDownloaded = computed(() => !!this.item()?.downloadRecordId);
  protected readonly previewSource = computed(() => {
    const item = this.item();
    return item?.previewSrc ?? item?.src ?? '';
  });
  private readonly favouriteKey = computed(() => {
    const item = this.item();
    return item?.nativeId ?? item?.id ?? '';
  });
  protected readonly isFavourite = computed(() =>
    this.media.isFavourite(this.favouriteKey()),
  );
  protected readonly isSaved = computed(() => {
    const item = this.item();
    return item ? this.media.isSavedMedia(item) : false;
  });

  protected readonly playlist = computed<readonly string[]>(() => {
    const known = this.contextIds().filter((id) => this.media.item(id) !== undefined);
    if (known.includes(this.itemId())) return known;
    return this.itemId() ? [this.itemId()] : [];
  });

  protected readonly position = computed(() => this.playlist().indexOf(this.itemId()));
  protected readonly counterLabel = computed(() =>
    this.i18n.t('preview.counter', {
      index: Math.max(this.position() + 1, 1),
      total: Math.max(this.playlist().length, 1),
    }),
  );
  protected readonly canPrev = computed(() => this.position() > 0);
  protected readonly canNext = computed(
    () => this.position() >= 0 && this.position() < this.playlist().length - 1,
  );

  protected readonly availableLabel = computed(() => {
    const item = this.item();
    return item ? this.i18n.formatDate(new Date(item.availableAt)) : '';
  });

  protected readonly kindLabel = computed(() =>
    this.i18n.t(this.isVideo() ? 'meta.video' : 'meta.image'),
  );

  protected readonly sizeLabel = computed(() => {
    const item = this.item();
    return item ? this.i18n.formatBytes(item.sizeBytes) : '';
  });

  protected readonly durationSeconds = computed(
    () => this.videoDuration() ?? this.item()?.durationSec ?? 0,
  );

  protected readonly progress = computed(() => {
    const total = this.durationSeconds();
    return total ? Math.min(100, (this.elapsed() / total) * 100) : 0;
  });

  protected readonly elapsedLabel = computed(() => this.i18n.formatDuration(Math.floor(this.elapsed())));

  protected readonly totalLabel = computed(() =>
    this.i18n.formatDuration(Math.floor(this.durationSeconds())),
  );

  protected readonly detailRows = computed<readonly DetailRow[]>(() => {
    const item = this.item();
    if (!item) return [];
    const rows: DetailRow[] = [];
    if (item.fileName) rows.push({ label: 'preview.fileName', value: item.fileName });
    if (item.width > 0 && item.height > 0) {
      rows.push({ label: 'preview.resolution', value: `${item.width} × ${item.height}` });
    }
    rows.push({ label: 'preview.size', value: this.sizeLabel() });
    if (item.mimeType) rows.push({ label: 'preview.fileType', value: item.mimeType });
    if (this.isVideo() && this.durationSeconds()) {
      rows.push({ label: 'preview.duration', value: this.totalLabel() });
    }
    rows.push({
      label: this.isDownloaded() ? 'preview.savedOn' : 'preview.foundOn',
      value: this.availableLabel(),
    });
    rows.push({ label: 'preview.source', value: this.i18n.t(this.sourceKey(item)) });
    return rows;
  });

  protected readonly collections = computed<readonly CollectionWithCount[]>(() =>
    this.media.collections(),
  );

  protected readonly saveProgress = computed(() => {
    const item = this.item();
    return item ? this.save.progressFor(item.nativeId ?? item.id) : 0;
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.pause());

    effect(() => {
      const id = this.item()?.id;
      untracked(() => {
        this.pause();
        this.elapsed.set(0);
        this.shared.set(false);
        this.videoError.set(false);
        this.videoDuration.set(null);
        void id;
      });
    });
  }

  /* ── Navigation ─────────────────────────────────────────────────────── */
  protected close(): void {
    const state = history.state as { navigationId?: number } | null;
    if ((state?.navigationId ?? 0) > 1) {
      this.location.back();
      return;
    }
    void this.router.navigate(['/home']);
  }

  protected previous(): void {
    if (!this.canPrev()) return;
    this.goTo(this.playlist()[this.position() - 1]);
  }

  protected next(): void {
    if (!this.canNext()) return;
    this.goTo(this.playlist()[this.position() + 1]);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || this.isTypingTarget(event.target)) return;
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        this.previous();
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.next();
        break;
      case 'Escape':
        if (
          this.detailsOpen() ||
          this.optionsOpen() ||
          this.collectionsOpen() ||
          this.historyDeleteOpen() ||
          this.fileDeleteOpen()
        ) {
          this.detailsOpen.set(false);
          this.optionsOpen.set(false);
          this.collectionsOpen.set(false);
          this.historyDeleteOpen.set(false);
          this.fileDeleteOpen.set(false);
          return;
        }
        this.close();
        break;
      default:
        break;
    }
  }

  /* ── Swipe (mobile) ─────────────────────────────────────────────────── */
  private touchStartX = 0;
  private touchStartY = 0;

  protected onTouchStart(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    this.touchStartX = touch?.clientX ?? 0;
    this.touchStartY = touch?.clientY ?? 0;
  }

  protected onTouchEnd(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - this.touchStartX;
    const dy = touch.clientY - this.touchStartY;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy)) return;
    const forward = this.i18n.isRtl() ? dx > 0 : dx < 0;
    if (forward) this.next();
    else this.previous();
  }

  /* ── Video ──────────────────────────────────────────────────────────── */
  protected onVideoMetadata(event: Event): void {
    const element = event.target as HTMLVideoElement | null;
    const duration = element?.duration ?? 0;
    if (Number.isFinite(duration) && duration > 0) {
      this.videoDuration.set(Math.round(duration));
    }
  }

  protected onVideoError(): void {
    this.videoError.set(true);
  }

  protected openInPlayer(): void {
    const item = this.item();
    if (!item?.sourceUri) return;
    void this.engine
      .openInPlayer(item.sourceUri, item.mimeType ?? 'video/mp4')
      .catch(() => this.toast.show('error.playerUnavailable', { tone: 'error' }));
  }

  /** Demo-only simulated playback (the browser has no native engine). */
  protected togglePlayback(): void {
    if (!this.isVideo() || this.isNative) return;
    if (this.playing()) {
      this.pause();
      return;
    }
    const total = this.durationSeconds();
    if (this.elapsed() >= total) this.elapsed.set(0);
    this.playing.set(true);
    this.timer = setInterval(() => this.tick(), 200);
  }

  private tick(): void {
    const total = this.durationSeconds();
    const value = this.elapsed() + 0.2;
    if (value >= total) {
      this.elapsed.set(total);
      this.pause();
      return;
    }
    this.elapsed.set(value);
  }

  private pause(): void {
    this.playing.set(false);
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /* ── Actions ────────────────────────────────────────────────────────── */
  protected async saveItem(): Promise<void> {
    const item = this.item();
    if (!item) return;
    await this.save.save([item]);
  }

  protected toggleFavourite(): void {
    const item = this.item();
    if (!item) return;
    const nowFavourite = this.media.toggleFavourite(this.favouriteKey());
    this.toast.show(nowFavourite ? 'toast.favoriteAdded' : 'toast.favoriteRemoved');
  }

  protected async share(): Promise<void> {
    const item = this.item();
    if (!item) return;

    if (this.engine.isNative && item.sourceUri) {
      try {
        await this.engine.share([
          { uri: item.sourceUri, mimeType: item.mimeType ?? 'image/jpeg' },
        ]);
        this.shared.set(true);
      } catch (error) {
        const key = errorKeyFor(toEngineError(error).code);
        this.toast.show(key ?? 'toast.shareFailed', { tone: 'error' });
      }
      return;
    }

    const url = new URL(item.src, location.origin).href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: APP_BRAND, text: this.kindLabel(), url });
        this.shared.set(true);
        return;
      } catch {
        return; // dismissed
      }
    }
    this.toast.show('toast.shareNote', { tone: 'info' });
    this.shared.set(true);
  }

  protected openVault(): void {
    this.optionsOpen.set(false);
    this.toast.show('toast.vaultSoon', { tone: 'info' });
  }

  protected addToCollection(collectionId: string): void {
    const item = this.item();
    const collection = this.media.collections().find((entry) => entry.id === collectionId);
    if (!item || !collection) return;
    this.media.addToCollection([item.id], collectionId);
    this.collectionsOpen.set(false);
    this.toast.show('library.collectionAdded', {
      params: { count: 1, name: this.collectionName(collection) },
    });
  }

  protected collectionName(collection: CollectionWithCount): string {
    return collection.nameKey ? this.i18n.t(collection.nameKey) : (collection.name ?? '');
  }

  /** "Remove from history": the file stays on the device. */
  protected async removeFromHistory(): Promise<void> {
    const item = this.item();
    if (!item) return;
    this.historyDeleteOpen.set(false);
    await this.advanceAfterRemoval(async () => {
      if (this.isDownloaded()) {
        await this.media.removeDownloads([item], false);
        this.toast.show('toast.removedFromHistory');
        return;
      }
      this.media.moveToDeleted([item.id]);
      this.toast.show('toast.deleted');
    });
  }

  /** "Delete file": removes the saved copy from the gallery. */
  protected async deleteFile(): Promise<void> {
    const item = this.item();
    if (!item) return;
    this.fileDeleteOpen.set(false);
    await this.advanceAfterRemoval(async () => {
      if (this.isDownloaded()) {
        const result = await this.media.removeDownloads([item], true);
        this.toast.show(result.deletedFiles > 0 ? 'toast.fileDeleted' : 'toast.fileGone');
        return;
      }
      this.media.moveToDeleted([item.id]);
      this.toast.show('toast.deleted');
    });
  }

  protected sourceKey(item: MediaItem): TranslationKey {
    switch (item.sourceApplication) {
      case 'business':
        return 'preview.sourceBusiness';
      case 'import':
        return 'preview.sourceImport';
      default:
        break;
    }
    switch (item.source) {
      case 'download':
        return 'preview.sourceDownload';
      case 'editor':
        return 'preview.sourceEditor';
      default:
        return 'preview.sourceStatus';
    }
  }

  private async advanceAfterRemoval(action: () => Promise<void>): Promise<void> {
    const ids = this.playlist();
    const index = this.position();
    await action();
    const remaining = ids.filter((id) => this.media.item(id) !== undefined);
    const nextId = remaining[Math.min(Math.max(index, 0), remaining.length - 1)];
    if (nextId) {
      this.goTo(nextId, remaining);
      return;
    }
    this.close();
  }

  private goTo(id: string, ids?: readonly string[]): void {
    this.pause();
    void this.router.navigate(['/preview', id], {
      replaceUrl: true,
      state: { ids: [...(ids ?? this.playlist())] },
    });
  }

  private readContext(): readonly string[] {
    const state = history.state as { ids?: unknown } | null;
    if (Array.isArray(state?.ids) && state.ids.length) return state.ids as string[];
    return this.media.all().map((entry) => entry.id);
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element) return false;
    const tag = element.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || element.isContentEditable;
  }
}
