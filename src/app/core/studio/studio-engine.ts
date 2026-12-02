import { InjectionToken, type Provider } from '@angular/core';

import type { CreationRecord, ExportRequest } from '../models/creation.model';
import type { DownloadRecordDto } from '../native/status-saver.types';
import { NativeStudioEngine } from './native-studio.engine';
import type {
  FrameCaptureRequest,
  GifOutcome,
  GifRequest,
  StudioCapabilities,
  StudioProgress,
  VideoEditRequest,
  VideoInfo,
  VideoMergeOutcome,
  VideoMergeRequest,
} from './studio-types';
import { WebStudioEngine } from './web-studio.engine';

/**
 * The processing seam for the Creative Studio.
 *
 * The UI only ever talks to this interface. On Android the adapter streams image bytes to
 * the Kotlin plugin and asks it to trim/compress video on the device; in a browser it uses
 * canvas, IndexedDB and the Web APIs — and reports honestly which capabilities it lacks.
 */
export interface StudioExportOutcome {
  readonly record: CreationRecord;
  /** The metadata row the Library consumes (same shape as a Phase 2 download). */
  readonly dto: DownloadRecordDto;
  /** True when the bytes exist only inside this browser session. */
  readonly simulated: boolean;
}

export interface StudioEngine {
  readonly mode: 'native' | 'web';

  capabilities(): StudioCapabilities;

  exportCreation(request: ExportRequest, onProgress?: StudioProgress): Promise<StudioExportOutcome>;

  videoInfo(url: string): Promise<VideoInfo>;
  trimVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome>;
  compressVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome>;
  muteVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome>;
  convertVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome>;
  captureFrame(request: FrameCaptureRequest & { url: string }): Promise<StudioExportOutcome>;
  mergeVideos(request: VideoMergeRequest): Promise<VideoMergeOutcome>;
  /** Cooperative cancellation for a running native render (merge/GIF/transcode). */
  cancelVideoWork(): Promise<void>;
  createGif(request: GifRequest): Promise<GifOutcome>;

  /** Web only: recreates object URLs for previously exported creations after a reload. */
  hydrate(): Promise<void>;
  deleteCreation(id: string, deleteFile: boolean): Promise<void>;
}

export const STUDIO_ENGINE = new InjectionToken<StudioEngine>('STUDIO_ENGINE');

export const STUDIO_ENGINE_PROVIDER: Provider = {
  provide: STUDIO_ENGINE,
  useFactory: () =>
    NativeStudioEngine.isAvailable() ? new NativeStudioEngine() : new WebStudioEngine(),
};

export function unsupported(message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = 'VIDEO_UNSUPPORTED';
  return error;
}
