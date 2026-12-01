import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

import type {
  DeleteOutcome,
  DownloadBatchDto,
  DownloadOutcomeDto,
  DownloadProgressEvent,
  EngineInfo,
  FolderAccessState,
  FolderProbeResult,
  ImportedSelection,
  MediaFileInfo,
  ScanOutcome,
  ShareItem,
  StatusMediaDto,
  StorageUsage,
} from './status-saver.types';
import type { DownloadRecordDto } from './status-saver.types';

/**
 * Typed contract for the first-party Kotlin plugin.
 *
 * Method names and payload shapes match `StatusSaverPlugin.kt` one-to-one. Anything the
 * native side cannot do rejects with a structured `code` from `NativeErrorCode`.
 */
export interface StatusSaverPlugin {
  getEngineInfo(): Promise<EngineInfo>;
  probeStatusFolders(): Promise<FolderProbeResult>;
  openWhatsApp(options: { sourceApplication: 'whatsapp' | 'business' }): Promise<{ opened: boolean }>;

  getSelectedFolder(): Promise<FolderAccessState>;
  requestStatusFolderAccess(options?: {
    preferredFolder?: 'whatsapp' | 'business';
    initialDocumentUri?: string;
  }): Promise<FolderAccessState>;
  verifyFolderAccess(): Promise<FolderAccessState>;
  revokeFolderAccess(): Promise<{ revoked: boolean }>;

  selectMediaFiles(): Promise<ImportedSelection>;
  listImports(): Promise<{ items: readonly StatusMediaDto[] }>;
  removeImport(options: { id: string }): Promise<{ removed: boolean }>;

  scanStatuses(): Promise<ScanOutcome>;
  refreshStatuses(): Promise<ScanOutcome>;
  getMediaFileInformation(options: {
    uri: string;
    mimeType?: string;
    withDuration?: boolean;
  }): Promise<MediaFileInfo>;
  getMediaThumbnail(options: {
    uri: string;
    mediaType: 'image' | 'video';
    version?: number;
  }): Promise<{ thumbnailUri: string | null }>;
  clearThumbnailCache(): Promise<{ cleared: boolean }>;

  downloadStatus(options: {
    id: string;
    sourceUri: string;
    fileName: string;
    mimeType?: string;
    mediaType: 'image' | 'video';
    sourceApplication: string;
    fileSize?: number;
  }): Promise<DownloadOutcomeDto>;
  downloadMultipleStatuses(options: {
    items: readonly {
      id: string;
      sourceUri: string;
      fileName: string;
      mimeType?: string;
      mediaType: 'image' | 'video';
      sourceApplication: string;
      fileSize?: number;
    }[];
  }): Promise<DownloadBatchDto>;
  getDownloadProgress(): Promise<{ active: Record<string, number> }>;
  listDownloads(): Promise<{ items: readonly DownloadRecordDto[] }>;
  verifyDownloads(options?: { prune?: boolean }): Promise<{ staleIds: readonly string[]; pruned: boolean }>;
  deleteDownload(options: { id: string; deleteFile?: boolean }): Promise<DeleteOutcome>;

  shareMedia(options: { items: readonly ShareItem[] }): Promise<{ shared: boolean }>;
  shareMultipleMedia(options: { items: readonly ShareItem[] }): Promise<{ shared: boolean }>;
  openInPlayer(options: { uri: string; mimeType?: string }): Promise<{ opened: boolean }>;

  getAvailableStorage(): Promise<StorageUsage>;
  toggleFavorite(options: { mediaId: string }): Promise<{ favorite: boolean }>;
  listFavorites(): Promise<{ ids: readonly string[] }>;

  addListener(
    eventName: 'downloadProgress',
    listener: (event: DownloadProgressEvent) => void,
  ): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

/** Registered lazily by Capacitor; safe to import on the web (it is inert there). */
export const StatusSaver = registerPlugin<StatusSaverPlugin>('StatusSaver');
