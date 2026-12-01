import { MEDIA_ITEMS } from '../data/media.data';
import type { MediaItem } from '../models/media.model';
import type {
  DeleteOutcome,
  DownloadBatchDto,
  DownloadOutcomeDto,
  DownloadProgressEvent,
  DownloadRecordDto,
  EngineInfo,
  FolderAccessState,
  FolderProbeResult,
  ImportedSelection,
  MediaFileInfo,
  ScanOutcome,
  ShareItem,
  StatusMediaDto,
  StorageUsage,
} from '../native/status-saver.types';
import { EngineError } from './engine-error';
import type { MediaEngine } from './media-engine';

const DEMO_ACCESS: FolderAccessState = {
  granted: true,
  persisted: true,
  readable: true,
  uri: 'demo://android/media/com.whatsapp/WhatsApp/Media/.Statuses',
  folderType: 'whatsapp',
  needsRegrant: false,
  selectedAt: Date.now(),
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Browser-only engine.
 *
 * The android build never uses this class. It exists so the Phase 1 screens stay
 * reviewable on the web, and it is explicit about being a simulation: `writesFiles` is
 * false, so the UI labels every save as simulated instead of claiming a file was written.
 */
export class DemoMediaEngine implements MediaEngine {
  readonly mode = 'demo' as const;
  readonly isNative = false;
  readonly writesFiles = false;

  private favouriteIds = new Set<string>();

  async engineInfo(): Promise<EngineInfo | null> {
    return null;
  }

  async probe(): Promise<FolderProbeResult | null> {
    return null;
  }

  async folderAccess(): Promise<FolderAccessState> {
    return DEMO_ACCESS;
  }

  async requestFolderAccess(): Promise<FolderAccessState> {
    await wait(500);
    return DEMO_ACCESS;
  }

  async verifyFolderAccess(): Promise<FolderAccessState> {
    return DEMO_ACCESS;
  }

  async revokeFolderAccess(): Promise<void> {
    await wait(150);
  }

  async selectFiles(): Promise<ImportedSelection> {
    await wait(400);
    return { items: [], skipped: 0 };
  }

  async scan(): Promise<ScanOutcome> {
    await wait(700);
    const media = MEDIA_ITEMS.filter((item) => item.source === 'status').map((item) => this.toDto(item));
    return {
      folderUri: DEMO_ACCESS.uri ?? '',
      folderType: 'whatsapp',
      scannedFolderLabel: null,
      scannedAt: Date.now(),
      media,
      skippedFiles: 0,
      unreadableFiles: 0,
    };
  }

  async thumbnail(item: StatusMediaDto): Promise<string | null> {
    return item.thumbnailUri;
  }

  async download(item: StatusMediaDto): Promise<DownloadOutcomeDto> {
    await wait(420);
    return {
      record: {
        id: item.id,
        originalFileName: item.fileName,
        savedFileName: item.fileName,
        savedUri: `demo://gallery/${item.id}`,
        mimeType: item.mimeType,
        mediaType: item.mediaType,
        fileSize: item.fileSize,
        downloadedAt: Date.now(),
        sourceApplication: item.sourceApplication,
        contentHash: null,
      },
      duplicate: false,
      bytesCopied: item.fileSize,
    };
  }

  async downloadMany(items: readonly StatusMediaDto[]): Promise<DownloadBatchDto> {
    const saved: DownloadOutcomeDto[] = [];
    for (const item of items) saved.push(await this.download(item));
    return {
      saved,
      duplicates: [],
      failed: [],
      savedCount: saved.length,
      duplicateCount: 0,
      failedCount: 0,
    };
  }

  progress(_listener: (event: DownloadProgressEvent) => void): () => void {
    return () => undefined;
  }

  async share(items: readonly ShareItem[]): Promise<void> {
    const first = items[0];
    if (!first) throw new EngineError('INVALID_ARGUMENT');
    if (typeof navigator.share === 'function') {
      await navigator.share({ url: new URL(first.uri, location.origin).href });
      return;
    }
    throw new EngineError('NO_SHARE_TARGET', 'Web Share API unavailable');
  }

  async openInPlayer(): Promise<void> {
    throw new EngineError('PLAYER_UNAVAILABLE');
  }

  async openWhatsApp(): Promise<void> {
    throw new EngineError('WHATSAPP_NOT_INSTALLED');
  }

  async storage(): Promise<StorageUsage | null> {
    return null;
  }

  async downloads(): Promise<readonly DownloadRecordDto[]> {
    return [];
  }

  async deleteDownload(): Promise<DeleteOutcome> {
    return { removed: true, fileDeleted: false };
  }

  async verifyDownloads(): Promise<readonly string[]> {
    return [];
  }

  async toggleFavorite(mediaId: string): Promise<boolean> {
    if (this.favouriteIds.has(mediaId)) {
      this.favouriteIds.delete(mediaId);
      return false;
    }
    this.favouriteIds.add(mediaId);
    return true;
  }

  async favorites(): Promise<readonly string[]> {
    return [...this.favouriteIds];
  }

  async fileInfo(): Promise<MediaFileInfo> {
    return {
      exists: true,
      sizeBytes: 0,
      displayName: null,
      mimeType: null,
      lastModified: Date.now(),
      durationMs: null,
    };
  }

  url(uri: string): string {
    return uri;
  }

  sourceFor(id: string): string | undefined {
    return MEDIA_ITEMS.find((item) => item.id === id)?.src;
  }

  private toDto(item: MediaItem): StatusMediaDto {
    return {
      id: item.id,
      fileName: `${item.id}.${item.kind === 'video' ? 'mp4' : 'webp'}`,
      mimeType: item.kind === 'video' ? 'video/mp4' : 'image/webp',
      mediaType: item.kind,
      sourceUri: `demo://status/${item.id}`,
      previewUri: item.src,
      thumbnailUri: item.src,
      fileSize: item.sizeBytes,
      lastModified: Date.parse(item.availableAt) || Date.now(),
      sourceApplication: 'whatsapp',
      origin: 'status',
    };
  }
}
