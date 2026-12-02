import { EngineError } from '../engine/engine-error';
import { effectiveCrop, filterChain, orientedSize, type PhotoEditState } from './photo-edit';

/**
 * Canvas plumbing for photos.
 *
 * Everything is drawn from the original source on every render: the edit state stays the
 * single source of truth and the source bytes are never rewritten, so repeated previews
 * cannot degrade the image.
 */

export interface LoadedImage {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly url: string;
  close(): void;
}

/**
 * Decode budget.
 *
 * A status folder can contain a deliberately hostile file. The WebView decodes bitmaps in
 * the app process, so a 30000 × 30000 "image" would be a one-file denial of service. These
 * limits reject that before a canvas is allocated; the native thumbnail path already samples
 * down, and the studio re-encodes at a bounded size.
 */
export const MAX_IMAGE_EDGE = 12_000;
export const MAX_IMAGE_PIXELS = 50_000_000;

export function assertDecodable(width: number, height: number): void {
  if (width <= 0 || height <= 0) throw new EngineError('SOURCE_MISSING');
  if (width > MAX_IMAGE_EDGE || height > MAX_IMAGE_EDGE || width * height > MAX_IMAGE_PIXELS) {
    throw new EngineError('UNSUPPORTED_FORMAT', `${width}x${height}`);
  }
}

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export async function loadImageFromUrl(url: string): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      try {
        assertDecodable(bitmap.width, bitmap.height);
      } catch (error) {
        bitmap.close();
        throw error;
      }
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        url,
        close: () => bitmap.close(),
      };
    } catch (error) {
      // A refused decode budget is final — do not retry it on the slower path.
      if (error instanceof EngineError) throw error;
      // Fall through to the <img> path (older WebViews, data URLs).
    }
  }
  return new Promise<LoadedImage>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      try {
        assertDecodable(image.naturalWidth, image.naturalHeight);
      } catch (error) {
        image.src = '';
        reject(error);
        return;
      }
      resolve({
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        url,
        close: () => {
          image.src = '';
        },
      });
    };
    image.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    image.src = url;
  });
}

export function objectUrlFor(file: Blob): string {
  return URL.createObjectURL(file);
}

export function releaseUrl(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
}

/** Draws the edited photo into `canvas`, which is sized to the requested output. */
export function drawPhoto(
  ctx: CanvasRenderingContext2D,
  image: LoadedImage,
  state: PhotoEditState,
  size: CanvasSize,
): void {
  const oriented = orientedSize(image.width, image.height, state.transform.rotate);
  const crop = effectiveCrop(image.width, image.height, state);

  // Step 1: rotate/flip and filter into the oriented frame — this is the "source" the crop
  // and the preview agree on, and it happens on every render so nothing is baked in.
  const orientedCanvas = createCanvas(oriented.width, oriented.height);
  const orientedCtx = orientedCanvas.getContext('2d');
  if (!orientedCtx) return;
  drawOriented(orientedCtx, image, state, oriented);

  // Step 2: place the crop into the requested output size.
  ctx.save();
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    orientedCanvas,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    size.width,
    size.height,
  );
  ctx.restore();
}

/** Draws the full rotated/flipped frame, independent of the crop. */
export function drawOriented(
  ctx: CanvasRenderingContext2D,
  image: LoadedImage,
  state: PhotoEditState,
  oriented: CanvasSize,
): void {
  ctx.save();
  ctx.clearRect(0, 0, oriented.width, oriented.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(oriented.width / 2, oriented.height / 2);
  ctx.rotate((state.transform.rotate * Math.PI) / 180);
  ctx.scale(state.transform.flipX ? -1 : 1, state.transform.flipY ? -1 : 1);
  const filter = filterChain(state);
  if (filter) ctx.filter = filter;

  const quarter = state.transform.rotate === 90 || state.transform.rotate === 270;
  const drawWidth = quarter ? oriented.height : oriented.width;
  const drawHeight = quarter ? oriented.width : oriented.height;
  ctx.drawImage(
    image.source,
    -drawWidth / 2,
    -drawHeight / 2,
    drawWidth,
    drawHeight,
  );
  ctx.restore();
}

/**
 * Unsharp mask for the Sharpness slider.
 *
 * Runs on the rendered canvas (not the source), is bounded by the output size, and is
 * skipped above 12 megapixels so a huge import cannot lock the UI thread. Values are the
 * same 0…100 the slider uses.
 */
export function applySharpen(
  canvas: HTMLCanvasElement,
  amount: number,
): void {
  if (amount <= 0) return;
  if (canvas.width * canvas.height > 12_000_000) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const strength = Math.min(1, amount / 100);
  const src = frame.data;
  const out = new Uint8ClampedArray(src.length);
  const width = frame.width;
  const height = frame.height;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const center = src[index + channel];
        let neighbours = 0;
        let count = 0;
        if (x > 0) {
          neighbours += src[index - 4 + channel];
          count += 1;
        }
        if (x < width - 1) {
          neighbours += src[index + 4 + channel];
          count += 1;
        }
        if (y > 0) {
          neighbours += src[index - width * 4 + channel];
          count += 1;
        }
        if (y < height - 1) {
          neighbours += src[index + width * 4 + channel];
          count += 1;
        }
        const average = count ? neighbours / count : center;
        out[index + channel] = center + (center - average) * strength * 1.6;
      }
      out[index + 3] = src[index + 3];
    }
  }
  frame.data.set(out);
  ctx.putImageData(frame, 0, 0);
}

export interface EncodeOptions {
  readonly mimeType: string;
  /** 0…1; ignored by PNG. */
  readonly quality?: number;
}

export async function encodeCanvas(
  canvas: HTMLCanvasElement,
  options: EncodeOptions,
): Promise<Blob> {
  const quality = options.quality ?? 0.92;
  const convertible = canvas as HTMLCanvasElement & {
    convertToBlob?: (options: { type: string; quality: number }) => Promise<Blob>;
  };
  if (typeof convertible.convertToBlob === 'function') {
    try {
      return await convertible.convertToBlob({ type: options.mimeType, quality });
    } catch {
      // Safari/older WebView: fall through to toBlob.
    }
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('ENCODE_FAILED'))),
      options.mimeType,
      quality,
    );
  });
}

/** Renders an edited photo at an exact size and encodes it. */
export async function exportPhoto(
  image: LoadedImage,
  state: PhotoEditState,
  size: CanvasSize,
  options: EncodeOptions,
): Promise<Blob> {
  const canvas = createCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  ctx.fillStyle = '#000000';
  drawPhoto(ctx, image, state, size);
  if (state.adjustments.sharpness > 0) applySharpen(canvas, state.adjustments.sharpness);
  return encodeCanvas(canvas, options);
}

/** Encodes any canvas the same way, used by the scene and collage renderers. */
export async function canvasBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality = 0.92,
): Promise<Blob> {
  return encodeCanvas(canvas, { mimeType, quality });
}
