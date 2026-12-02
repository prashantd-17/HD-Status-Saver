import { Injectable, inject } from '@angular/core';

import type { ImportedMedia } from '../studio/media-import.service';
import { createCanvas, encodeCanvas, loadImageFromUrl } from '../studio/raster';
import type { RgbaImage } from './enhance';
import { aspectRatio, dominantColour, megapixels, readExif, type ExifFacts } from './media-facts';
import { bitsPerPixel, dHash, sha256Hex, sizeVerdict, type SizeVerdict } from './perceptual';

/** Everything the information tool can honestly report about one file. */
export interface MediaFacts {
  readonly kind: 'image' | 'video';
  readonly width: number;
  readonly height: number;
  readonly ratio: string;
  readonly megapixels: number;
  readonly mimeType: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly bitsPerPixel: number;
  readonly verdict: SizeVerdict;
  readonly durationMs: number | null;
  /** Browsers do not expose a video's frame rate or track list; `null` means "unknown". */
  readonly frameRate: number | null;
  readonly hasAudio: boolean | null;
  readonly exif: ExifFacts;
  readonly dominant: { hex: string; label: string } | null;
  readonly sha256: string;
  readonly perceptual: string | null;
}

/** Canvas plumbing for the smart tools. Also the only place that decodes pixels. */
@Injectable({ providedIn: 'root' })
export class SmartMediaService {
  /** Decodes an image, downscaling for preview so a 24 MP photo cannot exhaust a phone. */
  async loadPixels(media: ImportedMedia, maxEdge = 2048): Promise<{ image: RgbaImage; scaled: boolean }> {
    const loaded = await loadImageFromUrl(media.url);
    try {
      const scale = Math.min(1, maxEdge / Math.max(loaded.width, loaded.height));
      const width = Math.max(1, Math.round(loaded.width * scale));
      const height = Math.max(1, Math.round(loaded.height * scale));
      const canvas = createCanvas(width, height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas 2D is not available');
      context.drawImage(loaded.source, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      return { image: { data: pixels.data, width, height }, scaled: scale < 1 };
    } finally {
      loaded.close();
    }
  }

  /** Full-resolution decode, used only at export time. */
  async loadFullPixels(media: ImportedMedia): Promise<RgbaImage> {
    const loaded = await loadImageFromUrl(media.url);
    try {
      const canvas = createCanvas(loaded.width, loaded.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas 2D is not available');
      context.drawImage(loaded.source, 0, 0);
      const pixels = context.getImageData(0, 0, loaded.width, loaded.height);
      return { data: pixels.data, width: loaded.width, height: loaded.height };
    } finally {
      loaded.close();
    }
  }

  toCanvas(image: RgbaImage): HTMLCanvasElement {
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is not available');
    const imageData = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    context.putImageData(imageData, 0, 0);
    return canvas;
  }

  async toBlob(image: RgbaImage, mimeType: string, quality = 0.94): Promise<Blob> {
    return encodeCanvas(this.toCanvas(image), { mimeType, quality });
  }

  async facts(media: ImportedMedia): Promise<MediaFacts> {
    const bytes = await this.readBytes(media.url);
    const sha256 = bytes ? await sha256Hex(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) : '';
    const exif = media.kind === 'image' && bytes ? readExif(bytes) : {};
    const common = {
      kind: media.kind,
      width: media.width,
      height: media.height,
      ratio: aspectRatio(media.width, media.height),
      megapixels: megapixels(media.width, media.height),
      mimeType: media.mimeType,
      fileName: media.fileName,
      sizeBytes: media.sizeBytes,
      bitsPerPixel: bitsPerPixel(media.sizeBytes, media.width, media.height),
      verdict: sizeVerdict(media.sizeBytes, media.kind),
      durationMs: media.durationMs ?? null,
      frameRate: null,
      hasAudio: null,
      sha256,
    };

    if (media.kind === 'video') {
      return { ...common, exif: {}, dominant: null, perceptual: null };
    }

    try {
      const { image } = await this.loadPixels(media, 256);
      return {
        ...common,
        exif,
        dominant: dominantColour(image.data),
        perceptual: dHash(image.data, image.width, image.height),
      };
    } catch {
      return { ...common, exif, dominant: null, perceptual: null };
    }
  }

  private async readBytes(url: string): Promise<Uint8Array | null> {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  }
}
