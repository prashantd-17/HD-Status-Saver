import { Capacitor } from '@capacitor/core';

import { StatusSaver } from '../native/status-saver.plugin';
import type {
  AdConsentOutcome,
  AdRuntimeState,
  BiometricState,
  CollectionRecordDto,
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
  NotificationState,
  ShareItem,
  StatusMediaDto,
  StorageUsage,
  TrashRecordDto,
  VaultItemDto,
  VaultStateDto,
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

  async collections(): Promise<readonly CollectionRecordDto[]> {
    const result = await StatusSaver.listCollections();
    return result.items;
  }

  saveCollection(collection: CollectionRecordDto): Promise<boolean> {
    return StatusSaver.saveCollection({
      id: collection.id,
      name: collection.name,
      coverUri: collection.coverUri,
      itemIds: [...collection.itemIds],
    }).then((result) => result.saved);
  }

  deleteCollection(id: string): Promise<boolean> {
    return StatusSaver.deleteCollection({ id }).then((result) => result.removed);
  }

  async trash(): Promise<readonly TrashRecordDto[]> {
    const result = await StatusSaver.listTrash();
    return result.items;
  }

  trashDownload(id: string): Promise<TrashRecordDto> {
    return StatusSaver.trashDownload({ id }).then((result) => result.record);
  }

  restoreTrash(id: string): Promise<boolean> {
    return StatusSaver.restoreTrash({ id }).then((result) => result.restored);
  }

  deleteTrash(id: string): Promise<boolean> {
    return StatusSaver.deleteTrash({ id }).then((result) => result.deleted);
  }

  emptyTrash(): Promise<number> {
    return StatusSaver.emptyTrash().then((result) => result.deleted);
  }

  clearTemporaryFiles(): Promise<number> {
    return StatusSaver.clearTemporaryFiles().then((result) => result.freedBytes);
  }

  shareText(text: string, subject?: string): Promise<boolean> {
    return StatusSaver.shareText({ text, subject }).then((result) => result.shared);
  }

  notificationState(): Promise<NotificationState> {
    return StatusSaver.notificationsState();
  }

  requestNotificationPermission(): Promise<NotificationState> {
    return StatusSaver.requestNotificationPermission();
  }

  setNotificationsEnabled(enabled: boolean): Promise<boolean> {
    return StatusSaver.setNotificationsEnabled({ enabled }).then((result) => result.applied);
  }

  appLockAvailable(): Promise<BiometricState> {
    return StatusSaver.appLockAvailable();
  }

  appLockAuthenticate(): Promise<boolean> {
    return StatusSaver.appLockAuthenticate().then((result) => result.unlocked);
  }

  adsState(): Promise<AdRuntimeState> {
    return StatusSaver.adsState();
  }

  requestAdConsent(): Promise<AdConsentOutcome> {
    return StatusSaver.requestAdConsent();
  }

  initializeAds(): Promise<boolean> {
    return StatusSaver.initializeAds().then((result) => result.initialized);
  }

  showAdBanner(placement: string, unitId: string): Promise<{ shown: boolean; reason?: string }> {
    return StatusSaver.showAdBanner({ placement, unitId });
  }

  hideAdBanner(): Promise<void> {
    return StatusSaver.hideAdBanner().then(() => undefined);
  }

  fileInfo(uri: string, mimeType: string | undefined, withDuration: boolean): Promise<MediaFileInfo> {
    return StatusSaver.getMediaFileInformation({ uri, mimeType, withDuration });
  }

  sharedMedia(): Promise<ImportedSelection> {
    return StatusSaver.getSharedMedia();
  }

  onSharedMedia(listener: (count: number) => void): () => void {
    let handle: { remove: () => Promise<void> } | null = null;
    let disposed = false;
    void StatusSaver.addListener('sharedMedia', (event) => listener(event.count)).then((registered) => {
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

  vaultState(): Promise<VaultStateDto> {
    return StatusSaver.vaultState();
  }

  vaultSetup(pin: string): Promise<VaultStateDto> {
    return StatusSaver.vaultSetup({ pin });
  }

  vaultUnlock(pin: string): Promise<VaultStateDto> {
    return StatusSaver.vaultUnlock({ pin });
  }

  async vaultUnlockBiometric(): Promise<boolean> {
    const result = await StatusSaver.vaultUnlockBiometric({});
    return result.unlocked;
  }

  vaultLock(): Promise<VaultStateDto> {
    return StatusSaver.vaultLock();
  }

  vaultChangePin(currentPin: string, newPin: string): Promise<VaultStateDto> {
    return StatusSaver.vaultChangePin({ currentPin, newPin });
  }

  vaultReset(): Promise<VaultStateDto> {
    return StatusSaver.vaultReset();
  }

  async vaultList(query: string): Promise<readonly VaultItemDto[]> {
    const result = await StatusSaver.vaultList({ query });
    return result.items;
  }

  async vaultAdd(input: { downloadId?: string; uri?: string }): Promise<VaultItemDto> {
    const result = await StatusSaver.vaultAdd(input);
    return result.item;
  }

  async vaultPreview(id: string): Promise<string> {
    const result = await StatusSaver.vaultPreview({ id });
    return this.url(result.uri);
  }

  vaultRemove(id: string): Promise<VaultStateDto> {
    return StatusSaver.vaultRemove({ id });
  }

  async vaultRestore(id: string): Promise<DownloadRecordDto> {
    const result = await StatusSaver.vaultRestore({ id });
    return result.record;
  }

  /** content:// and file:// URIs become the WebView's local https route. */
  url(uri: string): string {
    if (!uri) return '';
    if (!uri.startsWith('content://') && !uri.startsWith('file://')) return uri;
    const convert = Capacitor.convertFileSrc;
    return typeof convert === 'function' ? convert(uri) : uri;
  }
}
