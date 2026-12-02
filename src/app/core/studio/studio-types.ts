import type { CreationCategory, CreationRecord, ExportRequest, ExportResult } from '../models/creation.model';
import type { DownloadRecordDto } from '../native/status-saver.types';
import type { MediaKind } from '../models/media.model';

/**
 * Bridge payloads for the Phase 3 native work.
 *
 * Media bytes never travel as one big base64 string: images are streamed in base64 chunks
 * of ≤ 96 KB (a chunked upload), video never travels at all — the Kotlin side reads, trims
 * and writes on the device and only returns metadata.
 */

export interface CreationExportBegin {
  readonly fileName: string;
  readonly mimeType: string;
  readonly kind: MediaKind;
  readonly category: CreationCategory;
  readonly tool: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly durationMs?: number;
}

export interface CreationExportHandle {
  readonly uploadId: string;
  readonly maxChunkBytes: number;
}

export interface CreationExportFinish extends CreationRecord {}

export type VideoPreset = 'original' | 'high' | 'balanced' | 'small';

export interface VideoInfo {
  readonly uri: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  /** `null` when the platform cannot tell (browser metadata has no track list). */
  readonly hasAudio: boolean | null;
  /** Rotation reported by the container (0/90/180/270). */
  readonly rotation: number;
}

export interface VideoEditRequest {
  readonly uri: string;
  readonly fileName: string;
  readonly startMs?: number;
  readonly endMs?: number;
  readonly mute?: boolean;
  readonly preset?: VideoPreset;
}

export interface FrameCaptureRequest {
  readonly uri: string;
  readonly fileName: string;
  readonly atMs: number;
}

/** What a platform can actually do. The UI disables the rest and explains why. */
export interface StudioCapabilities {
  readonly exportImages: boolean;
  readonly exportVideo: boolean;
  readonly videoInfo: boolean;
  readonly videoTrim: boolean;
  readonly videoCompress: boolean;
  readonly videoMute: boolean;
  readonly videoFrame: boolean;
  readonly videoMerge: boolean;
  readonly videoGif: boolean;
  readonly videoConvert: boolean;
}

export interface VideoMergeRequest {
  /** Source URIs in the order the clips should play. */
  readonly uris: readonly string[];
  readonly fileName: string;
}

export interface VideoMergeOutcome extends StudioExportOutcomeLike {
  readonly audioKept: boolean;
  readonly clipCount: number;
}

export interface GifRequest {
  readonly uri: string;
  readonly url: string;
  readonly fileName: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly fps: number;
  readonly width: number;
  readonly height: number;
  readonly loop: boolean;
}

export interface GifOutcome extends StudioExportOutcomeLike {
  readonly frameCount: number;
}

/** Structural alias so this module needs no import from studio-engine (which imports it). */
export interface StudioExportOutcomeLike {
  readonly record: import('../models/creation.model').CreationRecord;
  readonly dto: DownloadRecordDto;
  readonly simulated: boolean;
}

export type StudioProgress = (percent: number) => void;

export interface StudioRequestContext {
  readonly request: ExportRequest;
  readonly onProgress?: StudioProgress;
}

export interface NativeExportResult {
  readonly record: CreationRecord;
  readonly simulated: boolean;
}
