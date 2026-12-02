import type { CreationRecord, ExportRequest } from '../models/creation.model';
import { creationFileName } from '../models/creation.model';
import type { DownloadRecordDto } from '../native/status-saver.types';
import { registerBlobUrl, forgetBlobUrl } from './blob-registry';
import { canvasBlob, createCanvas } from './raster';
import { unsupported, type StudioEngine, type StudioExportOutcome } from './studio-engine';
import { encodeGif, type GifFrame } from './gif-encoder';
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

const DB_NAME = 'hds-studio';
const STORE = 'blobs';
const META_KEY = 'hds.studio.creations';

/**
 * Browser adapter.
 *
 * Images are encoded with canvas and kept in IndexedDB, so creations survive a reload and
 * the Library can show them after a restart. Video *information* and single-frame capture
 * are real; trimming and compression need a re-encoder the browser does not reliably give
 * us, so those capabilities report `false` and the UI disables them with an explanation.
 */
export class WebStudioEngine implements StudioEngine {
  readonly mode = 'web' as const;

  private hydrated = false;

  capabilities(): StudioCapabilities {
    return {
      exportImages: true,
      exportVideo: false,
      videoInfo: true,
      videoTrim: false,
      videoCompress: false,
      videoMute: false,
      videoFrame: true,
      videoMerge: false,
      videoGif: true,
      videoConvert: false,
    };
  }

  async exportCreation(
    request: ExportRequest,
    onProgress?: StudioProgress,
  ): Promise<StudioExportOutcome> {
    onProgress?.(10);
    const id = `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const savedUri = `web://${id}`;
    const blob = request.blob;
    onProgress?.(40);
    await writeBlob(id, blob);
    onProgress?.(70);
    registerBlobUrl(savedUri, URL.createObjectURL(blob));

    const record: CreationRecord = {
      id,
      category: request.category,
      kind: request.kind,
      tool: request.tool,
      fileName: request.fileName,
      mimeType: request.mimeType,
      sizeBytes: blob.size,
      width: request.width,
      height: request.height,
      durationMs: request.durationMs,
      createdAt: new Date().toISOString(),
      savedUri,
    };
    this.saveRecord(record);
    onProgress?.(100);

    const dto: DownloadRecordDto = {
      id,
      originalFileName: request.fileName,
      savedFileName: request.fileName,
      savedUri,
      mimeType: request.mimeType,
      mediaType: request.kind,
      fileSize: blob.size,
      downloadedAt: Date.now(),
      sourceApplication: 'unknown',
      contentHash: null,
      creationCategory: request.category,
      tool: request.tool,
    };
    return { record, dto, simulated: true };
  }

  async videoInfo(url: string): Promise<VideoInfo> {
    const video = await loadVideo(url);
    const info: VideoInfo = {
      uri: url,
      fileName: '',
      mimeType: video.element.querySelector('source')?.type ?? 'video/mp4',
      durationMs: Number.isFinite(video.durationMs) ? Math.round(video.durationMs) : 0,
      width: video.width,
      height: video.height,
      sizeBytes: await sizeOf(url),
      hasAudio: null,
      rotation: 0,
    };
    video.release();
    return info;
  }

  async trimVideo(_request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    throw unsupported('browser cannot re-encode video');
  }

  async compressVideo(_request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    throw unsupported('browser cannot re-encode video');
  }

  async muteVideo(_request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    throw unsupported('browser cannot re-encode video');
  }

  async convertVideo(_request: VideoEditRequest & { url: string }): Promise<StudioExportOutcome> {
    throw unsupported('browser cannot re-encode video');
  }

  async mergeVideos(_request: VideoMergeRequest): Promise<VideoMergeOutcome> {
    throw unsupported('video merge needs the Android media codecs');
  }

  /**
   * Real GIF export in the browser: frames are drawn from the video element onto a
   * canvas and encoded as an animated GIF89a (see gif-encoder.ts). The result is a
   * genuine GIF kept in IndexedDB like every other web creation.
   */
  async createGif(request: GifRequest): Promise<GifOutcome> {
    const video = await loadVideo(request.url);
    try {
      const fps = Math.min(24, Math.max(1, request.fps));
      const durationMs = Math.max(200, request.endMs - request.startMs);
      const frameCount = Math.min(90, Math.max(2, Math.round((durationMs / 1000) * fps)));
      const width = Math.max(16, request.width);
      const height = Math.max(16, request.height);
      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw unsupported('canvas unavailable');
      const frames: GifFrame[] = [];
      for (let index = 0; index < frameCount; index++) {
        const atMs = request.startMs + (durationMs / frameCount) * index;
        await seekTo(video.element, atMs / 1000);
        ctx.drawImage(video.element, 0, 0, width, height);
        frames.push({ width, height, rgba: ctx.getImageData(0, 0, width, height).data });
      }
      const blob = encodeGif(frames, Math.max(2, Math.round(100 / fps)), request.loop);
      const outcome = await this.exportCreation({
        category: 'edited-photo',
        tool: 'gif-creator',
        fileName: request.fileName,
        mimeType: 'image/gif',
        kind: 'image',
        width,
        height,
        blob,
      });
      return { ...outcome, frameCount };
    } finally {
      video.release();
    }
  }

  async cancelVideoWork(): Promise<void> {
    /* Browser GIF export runs frame-by-frame in the page; nothing to interrupt remotely. */
  }

  async captureFrame(
    request: FrameCaptureRequest & { url: string },
  ): Promise<StudioExportOutcome> {
    const video = await loadVideo(request.url);
    try {
      await seekTo(video.element, Math.max(0, request.atMs) / 1000);
      const width = video.width || 1080;
      const height = video.height || 1920;
      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw unsupported('canvas unavailable');
      ctx.drawImage(video.element, 0, 0, width, height);
      const blob = await canvasBlob(canvas, 'image/jpeg', 0.94);
      return await this.exportCreation({
        category: 'edited-photo',
        tool: 'frame-capture',
        fileName: creationFileName('FRAME', 'image/jpeg'),
        mimeType: 'image/jpeg',
        kind: 'image',
        width,
        height,
        blob,
      });
    } finally {
      video.release();
    }
  }

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;
    for (const record of this.records()) {
      if (!record.id || !record.savedUri) continue;
      try {
        const blob = await readBlob(record.id);
        if (blob) registerBlobUrl(record.savedUri, URL.createObjectURL(blob));
      } catch {
        /* a missing blob only costs a thumbnail */
      }
    }
  }

  async deleteCreation(id: string, _deleteFile: boolean): Promise<void> {
    const record = this.records().find((entry) => entry.id === id);
    if (record?.savedUri) forgetBlobUrl(record.savedUri);
    await deleteBlob(id).catch(() => undefined);
    this.saveRecords(this.records().filter((entry) => entry.id !== id));
  }

  private records(): readonly CreationRecord[] {
    try {
      const raw = localStorage.getItem(META_KEY);
      return raw ? (JSON.parse(raw) as CreationRecord[]) : [];
    } catch {
      return [];
    }
  }

  private saveRecord(record: CreationRecord): void {
    this.saveRecords([record, ...this.records()]);
  }

  private saveRecords(records: readonly CreationRecord[]): void {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(records.slice(0, 60)));
    } catch {
      /* quota — the file itself is already in IndexedDB */
    }
  }
}

interface LoadedVideo {
  readonly element: HTMLVideoElement;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  release(): void;
}

function loadVideo(url: string): Promise<LoadedVideo> {
  return new Promise((resolve, reject) => {
    const element = document.createElement('video');
    element.preload = 'metadata';
    element.muted = true;
    element.playsInline = true;
    element.crossOrigin = 'anonymous';
    const cleanup = () => {
      element.onloadedmetadata = null;
      element.onerror = null;
    };
    element.onloadedmetadata = () => {
      cleanup();
      resolve({
        element,
        width: element.videoWidth,
        height: element.videoHeight,
        durationMs: element.duration * 1000,
        release: () => {
          element.removeAttribute('src');
          element.load();
        },
      });
    };
    element.onerror = () => {
      cleanup();
      reject(new Error('VIDEO_DECODE_FAILED'));
    };
    element.src = url;
  });
}

function seekTo(element: HTMLVideoElement, seconds: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('VIDEO_SEEK_TIMEOUT')), 5000);
    element.onseeked = () => {
      clearTimeout(timeout);
      element.onseeked = null;
      resolve();
    };
    element.currentTime = Math.min(seconds, Math.max(0, (element.duration || 0) - 0.05));
  });
}

async function sizeOf(url: string): Promise<number> {
  try {
    const response = await fetch(url);
    if (!response.ok) return 0;
    const blob = await response.blob();
    return blob.size;
  } catch {
    return 0;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IDB_FAILED'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IDB_FAILED'));
    transaction.oncomplete = () => db.close();
  });
}

async function writeBlob(id: string, blob: Blob): Promise<void> {
  await withStore('readwrite', (store) => store.put(blob, id));
}

async function readBlob(id: string): Promise<Blob | undefined> {
  const value = await withStore<Blob | undefined>('readonly', (store) => store.get(id));
  return value ?? undefined;
}

async function deleteBlob(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id));
}
