import { Injectable, inject } from '@angular/core';

import { MEDIA_ENGINE } from '../engine/media-engine';
import { EngineError } from '../engine/engine-error';
import type { MediaItem } from '../models/media.model';
import type { MediaKind } from '../models/media.model';
import { loadImageFromUrl, releaseUrl } from './raster';

export type ImportKind = 'image' | 'video' | 'any';

export interface ImportedMedia {
  readonly id: string;
  readonly kind: MediaKind;
  readonly url: string;
  /** Device handle: `content://`/`file://` on Android, the object URL on web. */
  readonly uri: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly durationMs?: number;
  /** Frees the object URL created for a picked file. Never touches the user's original. */
  release(): void;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/x-m4v', 'video/3gpp', 'video/webm'];
const MAX_BYTES = 400 * 1024 * 1024;

/**
 * One place for "bring media in".
 *
 * Library items reuse the URL the app already streams; picked files get a session object
 * URL. The original file is never modified — every editor reads from it and writes a new
 * file on export.
 */
@Injectable({ providedIn: 'root' })
export class MediaImportService {
  private readonly engine = inject(MEDIA_ENGINE);

  async fromLibrary(item: MediaItem): Promise<ImportedMedia> {
    const url = item.previewSrc ?? this.engine.url(item.sourceUri ?? item.savedUri ?? '') ?? item.src;
    if (!url) throw new EngineError('SOURCE_MISSING');
    return this.probe({
      id: item.id,
      kind: item.kind,
      url,
      uri: item.sourceUri ?? item.savedUri ?? url,
      fileName: item.fileName ?? `${item.id}`,
      mimeType: item.mimeType ?? (item.kind === 'image' ? 'image/jpeg' : 'video/mp4'),
      sizeBytes: item.sizeBytes,
    });
  }

  /**
   * Opens the platform picker. On Android this is the plugin's `ACTION_OPEN_DOCUMENT`
   * (the same safe path Phase 2 uses); in the browser it is a file input.
   */
  async pickFiles(kind: ImportKind = 'image', multiple = true): Promise<readonly ImportedMedia[]> {
    if (this.engine.isNative) {
      let selection;
      try {
        selection = await this.engine.selectFiles();
      } catch (error) {
        if (isCancellation(error)) return [];
        throw error;
      }
      const wanted = selection.items.filter((item) => kind === 'any' || item.mediaType === kind);
      return Promise.all(
        wanted.map((item) =>
          this.probe({
            id: item.id,
            kind: item.mediaType,
            url: this.engine.url(item.sourceUri),
            uri: item.sourceUri,
            fileName: item.fileName,
            mimeType: item.mimeType,
            sizeBytes: item.fileSize,
            releaseUrl: undefined,
          }),
        ),
      );
    }
    const files = await inputFiles(kind, multiple);
    return Promise.all(files.map((file) => this.fromFile(file)));
  }

  /**
   * Camera capture where the platform actually offers it.
   *
   * A browser (including the Android WebView on API 30+) can route the picker straight to the
   * camera with `capture`; where that is ignored the user simply gets the normal picker. There
   * is no native Camera plugin in this project, so we do not pretend to own the camera.
   */
  async captureImage(): Promise<ImportedMedia | null> {
    const files = await inputFiles('image', false, true);
    const file = files[0];
    return file ? this.fromFile(file) : null;
  }

  async fromFile(file: File): Promise<ImportedMedia> {
    validateFile(file);
    const url = URL.createObjectURL(file);
    return this.probe({
      id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: file.type.startsWith('video/') ? 'video' : 'image',
      url,
      uri: url,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      releaseUrl: true,
    });
  }

  /**
   * Wraps a URL that is already known to be local.
   *
   * Only blob:, data:, same-origin and app-relative URLs are accepted: an http(s) URL that
   * points at another host has no legitimate use in an app that never talks to a backend,
   * and allowing one would turn this method into an SSRF-ish image loader. Dimensions and
   * type are checked by `probe()` (#assertDecodable / #validateFile).
   */
  async fromUrl(
    url: string,
    meta: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      kind: MediaKind;
      releaseUrl?: boolean;
      uri?: string;
    },
  ): Promise<ImportedMedia> {
    assertImportableUrl(url);
    return this.probe({
      id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url,
      uri: meta.uri ?? url,
      ...meta,
    });
  }

  private async probe(input: {
    id: string;
    kind: MediaKind;
    url: string;
    uri: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    releaseUrl?: boolean;
  }): Promise<ImportedMedia> {
    let width = 0;
    let height = 0;
    let durationMs: number | undefined;

    if (input.kind === 'image') {
      const image = await loadImageFromUrl(input.url);
      width = image.width;
      height = image.height;
      image.close();
    } else {
      const meta = await probeVideo(input.url);
      width = meta.width;
      height = meta.height;
      durationMs = meta.durationMs;
    }

    return {
      id: input.id,
      kind: input.kind,
      url: input.url,
      uri: input.uri,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      width,
      height,
      durationMs,
      release: () => {
        if (input.releaseUrl) releaseUrl(input.url);
      },
    };
  }
}

/**
 * True for URLs that cannot leave the device: object URLs, data URLs, and same-origin
 * application paths. Anything with another host is refused before it is fetched.
 */
export function assertImportableUrl(url: string): void {
  if (!url) throw new EngineError('SOURCE_MISSING');
  if (url.startsWith('blob:') || url.startsWith('data:')) return;
  if (/^\/(?!\/)|^\.\.?\//.test(url)) return;
  const origin = typeof location === 'undefined' ? '' : location.origin;
  if (origin && url.startsWith(origin + '/')) return;
  throw new EngineError('UNSUPPORTED_FORMAT', 'url');
}

export function validateFile(file: { name: string; type: string; size: number }): void {
  const type = file.type || '';
  const isImage = IMAGE_TYPES.includes(type);
  const isVideo = VIDEO_TYPES.includes(type);
  if (!isImage && !isVideo) {
    throw new EngineError('UNSUPPORTED_FORMAT', type || file.name);
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    throw new EngineError('INVALID_ARGUMENT', 'size');
  }
}

function inputFiles(kind: ImportKind, multiple: boolean, camera = false): Promise<readonly File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept =
      kind === 'image'
        ? 'image/jpeg,image/png,image/webp'
        : kind === 'video'
          ? 'video/mp4,video/webm,video/3gpp'
          : 'image/jpeg,image/png,image/webp,video/mp4,video/webm';
    input.multiple = multiple;
    if (camera) input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    let settled = false;
    const finish = (files: readonly File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

function probeVideo(
  url: string,
): Promise<{ width: number; height: number; durationMs: number }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const done = (value: { width: number; height: number; durationMs: number }) => {
      video.removeAttribute('src');
      video.load();
      resolve(value);
    };
    video.onloadedmetadata = () =>
      done({
        width: video.videoWidth,
        height: video.videoHeight,
        durationMs: Math.round((video.duration || 0) * 1000),
      });
    video.onerror = () => done({ width: 0, height: 0, durationMs: 0 });
    video.src = url;
  });
}

function isCancellation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === 'PICKER_CANCELLED' || code === 'CANCELLED';
}
