import { InjectionToken, type Provider } from '@angular/core';

import type { MediaKind } from '../models/media.model';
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
import { DemoMediaEngine } from './demo-media.engine';
import { NativeMediaEngine } from './native-media.engine';

/**
 * The one interface the UI knows about.
 *
 * `NativeMediaEngine` talks to the Kotlin plugin; `DemoMediaEngine` keeps the browser
 * build reviewable. Nothing above this line ever branches on the platform, and the demo
 * engine is clearly flagged so simulated saves can be labelled as such in the UI.
 */
export interface MediaEngine {
  readonly mode: 'native' | 'demo';
  readonly isNative: boolean;

  engineInfo(): Promise<EngineInfo | null>;
  probe(): Promise<FolderProbeResult | null>;

  folderAccess(): Promise<FolderAccessState>;
  requestFolderAccess(preferred: 'whatsapp' | 'business'): Promise<FolderAccessState>;
  verifyFolderAccess(): Promise<FolderAccessState>;
  revokeFolderAccess(): Promise<void>;

  selectFiles(): Promise<ImportedSelection>;
  scan(): Promise<ScanOutcome>;
  thumbnail(item: StatusMediaDto): Promise<string | null>;

  download(item: StatusMediaDto): Promise<DownloadOutcomeDto>;
  downloadMany(items: readonly StatusMediaDto[]): Promise<DownloadBatchDto>;
  progress(listener: (event: DownloadProgressEvent) => void): () => void;

  share(items: readonly ShareItem[]): Promise<void>;
  openInPlayer(uri: string, mimeType: string): Promise<void>;
  openWhatsApp(application: 'whatsapp' | 'business'): Promise<void>;

  storage(): Promise<StorageUsage | null>;
  downloads(): Promise<readonly DownloadRecordDto[]>;
  deleteDownload(id: string, deleteFile: boolean): Promise<DeleteOutcome>;
  verifyDownloads(prune: boolean): Promise<readonly string[]>;

  toggleFavorite(mediaId: string): Promise<boolean>;
  favorites(): Promise<readonly string[]>;

  fileInfo(uri: string, mimeType: string | undefined, withDuration: boolean): Promise<MediaFileInfo>;
  url(uri: string): string;

  /** True when the engine writes real files. The UI uses this to label simulated saves. */
  readonly writesFiles: boolean;

  /** Demo only: resolves a gallery source for a mock id (assets, not device media). */
  sourceFor?(id: string): string | undefined;
}

export const MEDIA_ENGINE = new InjectionToken<MediaEngine>('MEDIA_ENGINE');

/** Chooses the native engine on a device and the demo engine in a browser. */
export const MEDIA_ENGINE_PROVIDER: Provider = {
  provide: MEDIA_ENGINE,
  useFactory: () => (NativeMediaEngine.isAvailable() ? new NativeMediaEngine() : new DemoMediaEngine()),
};

export function isMediaKind(value: unknown): value is MediaKind {
  return value === 'image' || value === 'video';
}
