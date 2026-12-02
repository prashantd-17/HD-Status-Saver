import type { Pixels, RgbaImage } from './enhance';

/**
 * Background removal without a neural network.
 *
 * This is **classical matting**, and the UI says so: the tool samples the border to estimate
 * the background colour, measures each pixel's distance from it in RGB, keeps only the
 * background-like region that is actually connected to the frame edge (so a blue shirt in
 * front of a blue wall is not erased), then feathers and shrinks the mask so the cutout does
 * not carry a halo.
 *
 * It is excellent for product shots, documents, screenshots and people against a plain or
 * evenly lit wall. It is **not** hair-level segmentation: wispy hair, glass, smoke and busy
 * backgrounds will come out rough, and the page says exactly that instead of pretending.
 */

export interface MatteSettings {
  /** Colour distance (0–160) below which a pixel counts as background. */
  readonly tolerance: number;
  /** Edge softening radius in pixels (0–6). */
  readonly feather: number;
  /** Erosion in pixels (0–4) — trims the halo a tolerance boundary leaves behind. */
  readonly shrink: number;
}

export const DEFAULT_MATTE: MatteSettings = { tolerance: 42, feather: 2, shrink: 1 };

export interface BackgroundEstimate {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** How uniform the border is: 0 = perfectly flat, higher = busier background. */
  readonly spread: number;
}

export interface MatteResult {
  /** 0 = fully removed, 255 = fully kept. */
  readonly mask: Pixels;
  readonly keptRatio: number;
  /** Sampled border statistics, so the UI can warn about busy backgrounds. */
  readonly background: BackgroundEstimate;
}

export type MatteBackground =
  | { readonly kind: 'transparent' }
  | { readonly kind: 'colour'; readonly colour: readonly [number, number, number] }
  | { readonly kind: 'image'; readonly image: RgbaImage };

/** Median border colour. Median, not mean, so one bright corner cannot skew the estimate. */
export function estimateBackground(image: RgbaImage): BackgroundEstimate {
  const { data, width, height } = image;
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.02));

  const sample = (x: number, y: number): void => {
    const offset = (y * width + x) * 4;
    reds.push(data[offset]);
    greens.push(data[offset + 1]);
    blues.push(data[offset + 2]);
  };

  for (let y = 0; y < height; y += 1) {
    for (let d = 0; d < band; d += 1) {
      sample(Math.min(width - 1, d), y);
      sample(Math.max(0, width - 1 - d), y);
    }
  }
  for (let x = 0; x < width; x += 1) {
    for (let d = 0; d < band; d += 1) {
      sample(x, Math.min(height - 1, d));
      sample(x, Math.max(0, height - 1 - d));
    }
  }

  const r = median(reds);
  const g = median(greens);
  const b = median(blues);
  let spread = 0;
  const samples = reds.length || 1;
  for (let index = 0; index < reds.length; index += 1) {
    spread += Math.abs(reds[index] - r) + Math.abs(greens[index] - g) + Math.abs(blues[index] - b);
  }
  return { r, g, b, spread: spread / samples };
}

/** Weighted RGB distance (green matters most to the eye, blue least). */
export function colourDistance(
  r: number,
  g: number,
  b: number,
  background: BackgroundEstimate,
): number {
  const dr = r - background.r;
  const dg = g - background.g;
  const db = b - background.b;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

/**
 * Builds the alpha mask: flood fill from the four edges through background-like pixels, so
 * only the *connected* background is removed, then expand-and-soften the boundary.
 */
export function buildMatte(image: RgbaImage, settings: MatteSettings = DEFAULT_MATTE): MatteResult {
  const { data, width, height } = image;
  const background = estimateBackground(image);
  const total = width * height;
  const tolerance = Math.max(1, settings.tolerance);
  // A busy border means the estimate is unreliable; widen the threshold so the fill still
  // finds a seam instead of carving stripes through the background.
  const threshold = tolerance + Math.min(40, background.spread * 0.35);

  const mask = new Uint8ClampedArray(total);
  mask.fill(255);
  const visited = new Uint8Array(total);
  const stack = new Int32Array(total);
  let top = 0;

  const push = (index: number): void => {
    if (index < 0 || index >= total || visited[index]) return;
    visited[index] = 1;
    stack[top] = index;
    top += 1;
  };

  const isBackgroundLike = (index: number): boolean => {
    const offset = index * 4;
    return colourDistance(data[offset], data[offset + 1], data[offset + 2], background) <= threshold;
  };

  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }

  while (top > 0) {
    top -= 1;
    const index = stack[top];
    if (!isBackgroundLike(index)) {
      mask[index] = 255;
      continue;
    }
    mask[index] = 0;
    const x = index % width;
    const y = (index - x) / width;
    // 4-neighbourhood keeps the fill from leaking through single-pixel gaps diagonally.
    if (x > 0) push(index - 1);
    if (x < width - 1) push(index + 1);
    if (y > 0) push(index - width);
    if (y < height - 1) push(index + width);
  }

  let softened = settings.feather > 0 ? featherMask(mask, width, height, settings.feather) : mask;
  if (settings.shrink > 0) softened = erodeMask(softened, width, height, settings.shrink);

  let kept = 0;
  for (let index = 0; index < total; index += 1) if (softened[index] > 127) kept += 1;

  return { mask: softened, keptRatio: kept / Math.max(1, total), background };
}

/** Box blur on the mask only — this is the feathering that removes the stair-stepped edge. */
export function featherMask(
  mask: Pixels,
  width: number,
  height: number,
  radius: number,
): Pixels {
  const safeRadius = Math.max(1, Math.round(radius));
  const horizontal = new Float32Array(mask.length);
  const output = new Uint8ClampedArray(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let samples = 0;
      for (let dx = -safeRadius; dx <= safeRadius; dx += 1) {
        const sx = Math.min(width - 1, Math.max(0, x + dx));
        sum += mask[y * width + sx];
        samples += 1;
      }
      horizontal[y * width + x] = sum / samples;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let samples = 0;
      for (let dy = -safeRadius; dy <= safeRadius; dy += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + dy));
        sum += horizontal[sy * width + x];
        samples += 1;
      }
      output[y * width + x] = sum / samples;
    }
  }
  return output;
}

/** Min filter — pulls the mask inward so no background fringe survives the cut. */
export function erodeMask(
  mask: Pixels,
  width: number,
  height: number,
  radius: number,
): Pixels {
  const safeRadius = Math.max(1, Math.round(radius));
  const output = new Uint8ClampedArray(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let minimum = 255;
      for (let dy = -safeRadius; dy <= safeRadius; dy += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + dy));
        for (let dx = -safeRadius; dx <= safeRadius; dx += 1) {
          const sx = Math.min(width - 1, Math.max(0, x + dx));
          const value = mask[sy * width + sx];
          if (value < minimum) minimum = value;
        }
      }
      output[y * width + x] = minimum;
    }
  }
  return output;
}

/** Composites the cutout onto transparency, a solid colour, or another image. */
export function compositeMatte(
  image: RgbaImage,
  mask: Pixels,
  background: MatteBackground,
): RgbaImage {
  const { data, width, height } = image;
  const output = new Uint8ClampedArray(data.length);

  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    const alpha = mask[index] / 255;
    let backR = 0;
    let backG = 0;
    let backB = 0;
    let backA = 0;

    if (background.kind === 'colour') {
      [backR, backG, backB] = background.colour;
      backA = 255;
    } else if (background.kind === 'image') {
      const source = background.image;
      const sx = Math.min(source.width - 1, Math.round((index % width) * (source.width / width)));
      const sy = Math.min(source.height - 1, Math.floor(index / width) * (source.height / height));
      const sourceOffset = (Math.round(sy) * source.width + sx) * 4;
      backR = source.data[sourceOffset];
      backG = source.data[sourceOffset + 1];
      backB = source.data[sourceOffset + 2];
      backA = 255;
    }

    output[offset] = data[offset] * alpha + backR * (1 - alpha);
    output[offset + 1] = data[offset + 1] * alpha + backG * (1 - alpha);
    output[offset + 2] = data[offset + 2] * alpha + backB * (1 - alpha);
    // Transparent mode keeps the matte itself as alpha; opaque modes stay fully opaque.
    output[offset + 3] = background.kind === 'transparent' ? data[offset + 3] * alpha : 255;
    if (background.kind === 'image' && backA === 0) output[offset + 3] = data[offset + 3] * alpha;
  }

  return { data: output, width, height };
}

/** Fraction of the frame the matte kept — the UI uses it to warn "almost nothing removed". */
export function matteCoverage(mask: Pixels): number {
  let kept = 0;
  for (let index = 0; index < mask.length; index += 1) if (mask[index] > 127) kept += 1;
  return kept / Math.max(1, mask.length);
}

function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
