import { Capacitor } from '@capacitor/core';

import { StatusSaver } from '../native/status-saver.plugin';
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
import type { MediaEngine } from './media-engine';

/**
 * Thin, typed adapter over the Kotlin plugin.
 *
 * It does not interpret failures: callers get the native code through the rejection and
 * decide what to show. No base64 blobs, no path juggling — content URIs are converted to the
 * WebView's own URL scheme and streamed by Capacitor.
 */
export class NativeMediaEngine implements MediaEngine {
  readonly mode = 'native' as const;
  readonly isNative = true;
  readonly writesFiles = true;

  static isAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  }

  engineInfo(): Promise<EngineInfo> {
    return StatusSaver.getEngineInfo();
  }

  probe(): Promise<FolderProbeResult> {
    return StatusSaver.probeStatusFolders();
  }

  folderAccess(): Promise<FolderAccessState> {
    return StatusSaver.getSelectedFolder();
  }

  requestFolderAccess(preferred: 'whatsapp' | 'business'): Promise<FolderAccessState> {
    return StatusSaver.requestStatusFolderAccess({ preferredFolder: preferred });
  }

  verifyFolderAccess(): Promise<FolderAccessState> {
    return StatusSaver.verifyFolderAccess();
  }

  revokeFolderAccess(): Promise<void> {
    return StatusSaver.revokeFolderAccess().then(() => undefined);
  }

  selectFiles(): Promise<ImportedSelection> {
    return StatusSaver.selectMediaFiles();
  }

  scan(): Promise<ScanOutcome> {
    return StatusSaver.scanStatuses();
  }

  async thumbnail(item: StatusMediaDto): Promise<string | null> {
    const result = await StatusSaver.getMediaThumbnail({
      uri: item.sourceUri,
      mediaType: item.mediaType,
      version: item.lastModified,
    });
    return result.thumbnailUri ? this.url(result.thumbnailUri) : null;
  }

  download(item: StatusMediaDto): Promise<DownloadOutcomeDto> {
    return StatusSaver.downloadStatus({
      id: item.id,
      sourceUri: item.sourceUri,
      fileName: item.fileName,
      mimeType: item.mimeType,
      mediaType: item.mediaType,
      sourceApplication: item.sourceApplication,
      fileSize: item.fileSize,
    });
  }

  downloadMany(items: readonly StatusMediaDto[]): Promise<DownloadBatchDto> {
    return StatusSaver.downloadMultipleStatuses({
      items: items.map((item) => ({
        id: item.id,
        sourceUri: item.sourceUri,
        fileName: item.fileName,
        mimeType: item.mimeType,
        mediaType: item.mediaType,
        sourceApplication: item.sourceApplication,
        fileSize: item.fileSize,
      })),
    });
  }

  progress(listener: (event: DownloadProgressEvent) => void): () => void {
    let handle: { remove: () => Promise<void> } | null = null;
    let disposed = false;
    void StatusSaver.addListener('downloadProgress', listener).then((registered) => {
      if (disposed) {
        void registered.remove();
        return;
      }
      handle = registered;
    });
    return () => {
      disposed = true;
      void handle?.remove();
    };
  }

  async share(items: readonly ShareItem[]): Promise<void> {
    await StatusSaver.shareMedia({ items });
  }

  async openInPlayer(uri: string, mimeType: string): Promise<void> {
    await StatusSaver.openInPlayer({ uri, mimeType });
  }

  async openWhatsApp(application: 'whatsapp' | 'business'): Promise<void> {
    await StatusSaver.openWhatsApp({ sourceApplication: application });
  }

  storage(): Promise<StorageUsage> {
    return StatusSaver.getAvailableStorage();
  }

  async downloads(): Promise<readonly DownloadRecordDto[]> {
    const result = await StatusSaver.listDownloads();
    return result.items;
  }

  deleteDownload(id: string, deleteFile: boolean): Promise<DeleteOutcome> {
    return StatusSaver.deleteDownload({ id, deleteFile });
  }

  async verifyDownloads(prune: boolean): Promise<readonly string[]> {
    const result = await StatusSaver.verifyDownloads({ prune });
    return result.staleIds;
  }

  async toggleFavorite(mediaId: string): Promise<boolean> {
    const result = await StatusSaver.toggleFavorite({ mediaId });
    return result.favorite;
  }

  async favorites(): Promise<readonly string[]> {
    const result = await StatusSaver.listFavorites();
    return result.ids;
  }

  fileInfo(uri: string, mimeType: string | undefined, withDuration: boolean): Promise<MediaFileInfo> {
    return StatusSaver.getMediaFileInformation({ uri, mimeType, withDuration });
  }

  /** content:// and file:// URIs become the WebView's local https route. */
  url(uri: string): string {
    if (!uri) return '';
    if (!uri.startsWith('content://') && !uri.startsWith('file://')) return uri;
    const convert = Capacitor.convertFileSrc;
    return typeof convert === 'function' ? convert(uri) : uri;
  }
}
