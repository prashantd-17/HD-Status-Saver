import type { FolderType, MediaKind, SourceApplication } from '../models/media.model';

// Re-exported so consumers of the native contract have one import site.
export type { FolderType, MediaKind, SourceApplication };

/**
 * Structured native failures.
 *
 * The plugin never returns translated copy — only these codes — so every message the
 * user sees comes from the dictionaries and works in all eleven languages.
 */
export type NativeErrorCode =
  | 'NO_FOLDER_SELECTED'
  | 'FOLDER_PERMISSION_LOST'
  | 'FOLDER_UNREADABLE'
  | 'FOLDER_EMPTY'
  | 'PICKER_CANCELLED'
  | 'PICKER_UNAVAILABLE'
  | 'SCAN_FAILED'
  | 'SOURCE_MISSING'
  | 'UNSUPPORTED_FORMAT'
  | 'READ_FAILED'
  | 'WRITE_FAILED'
  | 'INSUFFICIENT_STORAGE'
  | 'NO_SHARE_TARGET'
  | 'PLAYER_UNAVAILABLE'
  | 'WHATSAPP_NOT_INSTALLED'
  | 'STORAGE_UNAVAILABLE'
  | 'DATABASE_FAILED'
  | 'INVALID_ARGUMENT'
  | 'CANCELLED';

/** One accessible media file, as the native engine reports it. */
export interface StatusMediaDto {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaType: MediaKind;
  /** Content URI of the original file. Never a filesystem path. */
  readonly sourceUri: string;
  /** Streamable URL the WebView can load (same as `sourceUri` before conversion). */
  readonly previewUri: string;
  readonly thumbnailUri: string | null;
  readonly fileSize: number;
  readonly lastModified: number;
  readonly sourceApplication: SourceApplication;
  readonly origin: 'status' | 'import';
}

export interface FolderAccessState {
  readonly granted: boolean;
  readonly persisted: boolean;
  readonly readable: boolean;
  readonly uri: string | null;
  readonly folderType: FolderType;
  readonly needsRegrant: boolean;
  readonly selectedAt: number | null;
}

export interface FolderCandidate {
  readonly key: string;
  readonly sourceApplication: SourceApplication;
  readonly treeUri: string;
  readonly initialDocumentUri: string;
  readonly coveredByGrant: boolean;
  readonly readable: boolean;
}

export interface StorageVolume {
  readonly key: string;
  readonly path: string;
  readonly removable: boolean;
  readonly available: boolean;
}

export interface FolderProbeResult {
  readonly whatsappInstalled: boolean;
  readonly businessInstalled: boolean;
  readonly candidates: readonly FolderCandidate[];
  readonly volumes: readonly StorageVolume[];
}

export interface ScanOutcome {
  readonly folderUri: string;
  readonly folderType: FolderType;
  readonly scannedFolderLabel: string | null;
  readonly scannedAt: number;
  readonly media: readonly StatusMediaDto[];
  readonly skippedFiles: number;
  readonly unreadableFiles: number;
}

export interface ImportedSelection {
  readonly items: readonly StatusMediaDto[];
  readonly skipped: number;
}

export interface DownloadRecordDto {
  readonly id: string;
  readonly originalFileName: string;
  readonly savedFileName: string;
  readonly savedUri: string;
  readonly mimeType: string;
  readonly mediaType: MediaKind;
  readonly fileSize: number;
  readonly downloadedAt: number;
  readonly sourceApplication: SourceApplication;
  readonly contentHash: string | null;
  /** Phase 3: set when the row was produced by a studio export. */
  readonly creationCategory?: string | null;
  readonly tool?: string | null;
}

/** Phase 4: on-device OCR result. `script` tells the UI which recogniser won. */
export interface OcrResultDto {
  readonly text: string;
  readonly script: 'latin' | 'devanagari' | 'mixed' | 'unknown';
  /** Languages the bundled models cover, so the UI never over-promises. */
  readonly languages: readonly string[];
}

export interface DownloadOutcomeDto {
  readonly record: DownloadRecordDto;
  readonly duplicate: boolean;
  readonly bytesCopied: number;
}

export interface DownloadFailureDto {
  readonly id: string;
  readonly code: NativeErrorCode | string;
  readonly detail?: string;
}

export interface DownloadBatchDto {
  readonly saved: readonly DownloadOutcomeDto[];
  readonly duplicates: readonly DownloadOutcomeDto[];
  readonly failed: readonly DownloadFailureDto[];
  readonly savedCount: number;
  readonly duplicateCount: number;
  readonly failedCount: number;
}

export interface MediaFileInfo {
  readonly exists: boolean;
  readonly sizeBytes: number;
  readonly displayName: string | null;
  readonly mimeType: string | null;
  readonly lastModified: number;
  readonly durationMs: number | null;
}

export interface StorageUsage {
  readonly freeBytes: number;
  readonly totalBytes: number;
  readonly cacheBytes: number;
  readonly thumbnailCacheBytes: number;
  readonly downloadFolder: string;
}

export interface EngineInfo {
  readonly androidSdk: number;
  readonly manufacturer: string;
  readonly model: string;
  readonly databaseVersion: number;
  readonly whatsappInstalled: boolean;
  readonly businessInstalled: boolean;
  readonly supportedImageExtensions: readonly string[];
  readonly supportedVideoExtensions: readonly string[];
  readonly downloadFolderImages: string;
  readonly downloadFolderVideos: string;
  readonly legacyStoragePermission: boolean;
}

export interface DownloadProgressEvent {
  readonly id: string;
  readonly percent: number;
}

export interface ShareItem {
  readonly uri: string;
  readonly mimeType: string;
}

export interface DeleteOutcome {
  readonly removed: boolean;
  readonly fileDeleted: boolean;
}

export const EMPTY_FOLDER_ACCESS: FolderAccessState = {
  granted: false,
  persisted: false,
  readable: false,
  uri: null,
  folderType: 'unknown',
  needsRegrant: false,
  selectedAt: null,
};


/* ── Phase 5 ─────────────────────────────────────────────────────────────── */

/** A user collection. Metadata only — media bytes always stay where they are. */
export interface CollectionRecordDto {
  readonly id: string;
  readonly name: string;
  readonly coverUri: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly itemIds: readonly string[];
}

/** A file the user deleted from the app's Library, held in app-private storage. */
export interface TrashRecordDto {
  readonly id: string;
  readonly downloadId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaType: MediaKind;
  readonly fileSize: number;
  readonly deletedAt: number;
  readonly expiresAt: number;
  /** True when the app still holds a copy it can restore. */
  readonly recoverable: boolean;
}

export interface NotificationState {
  readonly supported: boolean;
  /** Android 13+ requires a runtime permission; earlier versions do not. */
  readonly permissionRequired: boolean;
  readonly granted: boolean;
}

export interface BiometricState {
  readonly available: boolean;
  readonly reason?: string;
}

export interface AdRuntimeState {
  readonly enabled: boolean;
  readonly configured: boolean;
  readonly initialised: boolean;
  readonly consentRequired: boolean;
  readonly consentObtained: boolean;
}

export interface AdConsentOutcome {
  readonly required: boolean;
  readonly obtained: boolean;
  /** False when the UMP dependency is not present in the build. */
  readonly supported: boolean;
}

/* ── Completion pass: vault, merge, GIF, share intake ─────────────────── */

export interface VaultItemDto {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaType: MediaKind;
  readonly sizeBytes: number;
  readonly encryptedBytes: number;
  readonly createdAt: number;
}

export interface VaultStateDto {
  readonly configured: boolean;
  readonly unlocked: boolean;
  readonly biometricAvailable: boolean;
  readonly itemCount: number;
  readonly totalBytes: number;
}

export const LOCKED_VAULT: VaultStateDto = {
  configured: false,
  unlocked: false,
  biometricAvailable: false,
  itemCount: 0,
  totalBytes: 0,
};
