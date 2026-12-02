import { Capacitor } from '@capacitor/core';

import type { CreationRecord, ExportRequest } from '../models/creation.model';
import { StatusSaver } from '../native/status-saver.plugin';
import type { DownloadRecordDto } from '../native/status-saver.types';
import { EngineError } from '../engine/engine-error';
import type { StudioEngine, StudioExportOutcome } from './studio-engine';
import type {
  CreationExportBegin,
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

/** 96 KB of raw bytes per bridge call keeps every base64 string small and memory flat. */
const CHUNK_BYTES = 96 * 1024;

/**
 * Android adapter.
 *
 * Images are streamed to Kotlin in chunks and published to MediaStore there; videos are
 * never transferred at all — the device reads, edits and writes them, and only metadata
 * comes back.
 */
export class NativeStudioEngine implements StudioEngine {
  readonly mode = 'native' as const;

  static isAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  }

  capabilities(): StudioCapabilities {
    return {
      exportImages: true,
      exportVideo: false,
      videoInfo: true,
      videoTrim: true,
      videoCompress: true,
      videoMute: true,
      videoFrame: true,
      videoMerge: true,
      videoGif: true,
      videoConvert: true,
    };
  }

  async exportCreation(
    request: ExportRequest,
    onProgress?: StudioProgress,
  ): Promise<StudioExportOutcome> {
    const begin: CreationExportBegin = {
      fileName: request.fileName,
      mimeType: request.mimeType,
      kind: request.kind,
      category: request.category,
      tool: request.tool,
      width: request.width,
      height: request.height,
      sizeBytes: request.blob.size,
      durationMs: request.durationMs,
    };

    const handle = await StatusSaver.beginCreationExport(begin);
    try {
      const buffer = new Uint8Array(await request.blob.arrayBuffer());
      const total = buffer.byteLength;
      const step = Math.min(CHUNK_BYTES, handle.maxChunkBytes || CHUNK_BYTES);
      for (let offset = 0; offset < total; offset += step) {
        const slice = buffer.subarray(offset, Math.min(total, offset + step));
        await StatusSaver.appendCreationExport({
          uploadId: handle.uploadId,
          chunk: toBase64(slice),
        });
        onProgress?.(Math.min(99, Math.round(((offset + slice.length) / total) * 100)));
      }
      const dto = await StatusSaver.finishCreationExport({ uploadId: handle.uploadId });
      onProgress?.(100);
      return { record: toRecord(dto), dto, simulated: false };
    } catch (error) {
      await StatusSaver.abortCreationExport({ uploadId: handle.uploadId }).catch(() => undefined);
      throw error;
    }
  }

  videoInfo(url: string): Promise<VideoInfo> {
    return StatusSaver.getVideoInfo({ uri: url });
  }

  async trimVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    const dto = await StatusSaver.trimVideo(toEditPayload(request));
    return { record: toRecord(dto), dto, simulated: false };
  }

  async compressVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    const dto = await StatusSaver.compressVideo(toEditPayload(request));
    return { record: toRecord(dto), dto, simulated: false };
  }

  async muteVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    const dto = await StatusSaver.muteVideo(toEditPayload(request));
    return { record: toRecord(dto), dto, simulated: false };
  }

  async convertVideo(request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    const dto = await StatusSaver.convertVideo(toEditPayload(request));
    return { record: toRecord(dto), dto, simulated: false };
  }

  async mergeVideos(request: VideoMergeRequest): Promise<VideoMergeOutcome> {
    const result = await StatusSaver.mergeVideos({ uris: request.uris, fileName: request.fileName });
    return {
      record: toRecord(result.record),
      dto: result.record,
      simulated: false,
      audioKept: result.audioKept,
      clipCount: result.clipCount,
    };
  }

  async createGif(request: GifRequest): Promise<GifOutcome> {
    const result = await StatusSaver.createGif({
      uri: request.uri,
      fileName: request.fileName,
      startMs: request.startMs,
      endMs: request.endMs,
      fps: request.fps,
      width: request.width,
      height: request.height,
      loop: request.loop,
    });
    return {
      record: toRecord(result.record),
      dto: result.record,
      simulated: false,
      frameCount: result.frameCount,
    };
  }

  async cancelVideoWork(): Promise<void> {
    await StatusSaver.cancelMediaJobs().catch(() => undefined);
  }

  async captureFrame(
    request: FrameCaptureRequest & { url: string },
  ): Promise<StudioExportOutcome> {
    const dto = await StatusSaver.captureVideoFrame({
      uri: request.url,
      fileName: request.fileName,
      atMs: request.atMs,
    });
    return { record: toRecord(dto), dto, simulated: false };
  }

  async hydrate(): Promise<void> {
    // Nothing to hydrate: Android reads its own SQLite rows.
  }

  async deleteCreation(_id: string, _deleteFile: boolean): Promise<void> {
    // Handled by the Phase 2 deleteDownload flow, which already owns the DB row.
    throw new EngineError('INVALID_ARGUMENT', 'use deleteDownload');
  }
}

function toEditPayload(request: VideoEditRequest & { url: string }): VideoEditRequest {
  return {
    uri: request.url,
    fileName: request.fileName,
    startMs: request.startMs,
    endMs: request.endMs,
    mute: request.mute,
    preset: request.preset,
  };
}

function toRecord(dto: DownloadRecordDto): CreationRecord {
  return {
    id: dto.id,
    category: (dto.creationCategory ?? 'edited-photo') as CreationRecord['category'],
    kind: dto.mediaType,
    tool: dto.tool ?? 'studio',
    fileName: dto.savedFileName,
    mimeType: dto.mimeType,
    sizeBytes: dto.fileSize,
    width: 0,
    height: 0,
    createdAt: new Date(dto.downloadedAt).toISOString(),
    savedUri: dto.savedUri,
  };
}

/** btoa only accepts binary strings; build them in bounded pieces. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
