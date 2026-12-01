import type { MediaItem } from '../models/media.model';
import type { DownloadRecordDto, StatusMediaDto } from '../native/status-saver.types';
import type { MediaEngine } from './media-engine';

/** Native status → the shape the Phase 1 screens already render. */
export function statusToMediaItem(dto: StatusMediaDto, engine: MediaEngine): MediaItem {
  const previewSrc = engine.url(dto.previewUri);
  return {
    id: dto.id,
    kind: dto.mediaType,
    src: dto.thumbnailUri ? engine.url(dto.thumbnailUri) : previewSrc,
    previewSrc,
    thumbnailSrc: dto.thumbnailUri ? engine.url(dto.thumbnailUri) : undefined,
    width: 0,
    height: 0,
    sizeBytes: dto.fileSize,
    availableAt: new Date(dto.lastModified || Date.now()).toISOString(),
    source: 'status',
    collectionIds: [],
    tags: [dto.fileName, dto.mimeType, dto.sourceApplication],
    fileName: dto.fileName,
    mimeType: dto.mimeType,
    sourceUri: dto.sourceUri,
    nativeId: dto.id,
    origin: dto.origin,
    sourceApplication: dto.sourceApplication,
  };
}

/** A saved copy → the same shape, so Library, Home and Preview need no special cases. */
export function downloadToMediaItem(record: DownloadRecordDto, engine: MediaEngine): MediaItem {
  const src = engine.url(record.savedUri);
  return {
    id: `dl-${record.id}`,
    kind: record.mediaType,
    src,
    previewSrc: src,
    width: 0,
    height: 0,
    sizeBytes: record.fileSize,
    availableAt: new Date(record.downloadedAt).toISOString(),
    source: 'download',
    collectionIds: [],
    tags: [record.savedFileName, record.mimeType, record.sourceApplication],
    fileName: record.savedFileName,
    mimeType: record.mimeType,
    sourceUri: record.savedUri,
    savedUri: record.savedUri,
    downloadRecordId: record.id,
    isDownloaded: true,
    origin: 'download',
    sourceApplication: record.sourceApplication,
  };
}
