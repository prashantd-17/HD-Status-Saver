import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

import type {
  AdConsentOutcome,
  AdRuntimeState,
  BiometricState,
  CollectionRecordDto,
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
  VaultItemDto,
  VaultStateDto,
  NotificationState,
  StorageUsage,
  TrashRecordDto,
} from './status-saver.types';
import type { DownloadRecordDto, OcrResultDto } from './status-saver.types';
import type {
  CreationExportBegin,
  CreationExportHandle,
  FrameCaptureRequest,
  VideoEditRequest,
  VideoInfo,
} from '../studio/studio-types';

/**
 * Typed contract for the first-party Kotlin plugin.
 *
 * Method names and payload shapes match `StatusSaverPlugin.kt` one-to-one. Anything the
 * native side cannot do rejects with a structured `code` from `NativeErrorCode`.
 */
export interface StatusSaverPlugin {
  /* ── Phase 3: studio export and video tools ─────────────────────────────── */

  beginCreationExport(options: CreationExportBegin): Promise<CreationExportHandle>;
  appendCreationExport(options: { uploadId: string; chunk: string }): Promise<{ received: number }>;
  finishCreationExport(options: { uploadId: string }): Promise<DownloadRecordDto>;
  abortCreationExport(options: { uploadId: string }): Promise<{ aborted: boolean }>;

  getVideoInfo(options: { uri: string }): Promise<VideoInfo>;
  trimVideo(options: VideoEditRequest): Promise<DownloadRecordDto>;
  compressVideo(options: VideoEditRequest): Promise<DownloadRecordDto>;
  convertVideo(options: VideoEditRequest): Promise<DownloadRecordDto>;
  mergeVideos(options: {
    uris: readonly string[];
    fileName: string;
  }): Promise<{ record: DownloadRecordDto; audioKept: boolean; clipCount: number }>;
  createGif(options: {
    uri: string;
    fileName: string;
    startMs: number;
    endMs: number;
    fps: number;
    width: number;
    height: number;
    loop: boolean;
  }): Promise<{ record: DownloadRecordDto; frameCount: number; durationMs: number }>;
  muteVideo(options: VideoEditRequest): Promise<DownloadRecordDto>;
  captureVideoFrame(options: FrameCaptureRequest): Promise<DownloadRecordDto>;
  cancelMediaJobs(): Promise<{ cancelled: boolean }>;

  /** Phase 4: offline OCR using the ML Kit models bundled in the APK. */
  recognizeText(options: { uri: string }): Promise<OcrResultDto>;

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


  /* ── Phase 5 ─────────────────────────────────────────────────────────── */
  listCollections(): Promise<{ items: readonly CollectionRecordDto[] }>;
  saveCollection(options: {
    id: string;
    name: string;
    coverUri?: string | null;
    itemIds: readonly string[];
  }): Promise<{ saved: boolean }>;
  deleteCollection(options: { id: string }): Promise<{ removed: boolean }>;

  listTrash(): Promise<{ items: readonly TrashRecordDto[] }>;
  trashDownload(options: { id: string }): Promise<{ record: TrashRecordDto }>;
  restoreTrash(options: { id: string }): Promise<{ restored: boolean }>;
  deleteTrash(options: { id: string }): Promise<{ deleted: boolean }>;
  emptyTrash(): Promise<{ deleted: number }>;

  clearTemporaryFiles(): Promise<{ freedBytes: number }>;
  shareText(options: { text: string; subject?: string }): Promise<{ shared: boolean }>;

  notificationsState(): Promise<NotificationState>;
  requestNotificationPermission(): Promise<NotificationState>;
  setNotificationsEnabled(options: { enabled: boolean }): Promise<{ applied: boolean }>;

  appLockAvailable(): Promise<BiometricState>;
  appLockAuthenticate(): Promise<{ unlocked: boolean }>;

  adsState(): Promise<AdRuntimeState>;
  requestAdConsent(): Promise<AdConsentOutcome>;
  initializeAds(): Promise<{ initialized: boolean }>;
  /* ── Shell chrome ────────────────────────────────────────────────────── */
  /** Status/navigation bar colour and icon brightness for the resolved theme. */
  setSystemBars(options: { light: boolean }): Promise<void>;

  showAdBanner(options: { placement: string; unitId: string }): Promise<{ shown: boolean; reason?: string }>;
  hideAdBanner(): Promise<{ hidden: boolean }>;

  /** Media another app shared into HD Status Saver (recorded as imports). */
  getSharedMedia(): Promise<ImportedSelection>;

  /* ── Private Vault (AES-256-GCM, Android Keystore, PBKDF2 PIN verifier) ── */
  vaultState(): Promise<VaultStateDto>;
  vaultSetup(options: { pin: string }): Promise<VaultStateDto>;
  vaultUnlock(options: { pin: string }): Promise<VaultStateDto>;
  vaultUnlockBiometric(options?: { title?: string; cancel?: string }): Promise<{ unlocked: boolean }>;
  vaultLock(): Promise<VaultStateDto>;
  vaultChangePin(options: { currentPin: string; newPin: string }): Promise<VaultStateDto>;
  vaultReset(): Promise<VaultStateDto>;
  vaultList(options?: { query?: string }): Promise<{ items: readonly VaultItemDto[]; state: VaultStateDto }>;
  vaultAdd(options: { downloadId?: string; uri?: string }): Promise<{ item: VaultItemDto; state: VaultStateDto }>;
  vaultPreview(options: { id: string }): Promise<{ uri: string }>;
  vaultRemove(options: { id: string }): Promise<VaultStateDto>;
  vaultRestore(options: { id: string }): Promise<{ record: DownloadRecordDto }>;

  addListener(
    eventName: 'downloadProgress',
    listener: (event: DownloadProgressEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'sharedMedia',
    listener: (event: { count: number }) => void,
  ): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

/** Registered lazily by Capacitor; safe to import on the web (it is inert there). */
export const StatusSaver = registerPlugin<StatusSaverPlugin>('StatusSaver');
