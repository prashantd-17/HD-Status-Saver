/**
 * Animated GIF89a encoder (pure TypeScript, no dependency).
 *
 * Mirrors the Android encoder in `GifEncoder.kt`: frames are reduced to one
 * <= 256-colour median-cut palette and LZW-compressed into a real animated GIF.
 * It exists so the browser build can produce genuine GIFs from canvas frames,
 * and so the format logic can be unit-tested in Node (scripts/tests/gif.test.ts).
 */

export interface GifFrame {
  readonly width: number;
  readonly height: number;
  /** RGBA pixels, row-major, `width * height * 4` bytes. */
  readonly rgba: Uint8ClampedArray;
}

const MAX_SAMPLES = 60_000;

export function encodeGif(frames: readonly GifFrame[], delayCs: number, loop: boolean): Blob {
  if (!frames.length) throw new Error('GIF_NO_FRAMES');
  const { width, height } = frames[0];
  const palette = buildPalette(frames);
  const paletteSize = paletteSizeFor(palette.length);
  const lookup = new Map<number, number>();
  palette.forEach((color, index) => lookup.set(color, index));

  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  const pushShort = (value: number) => push(value & 0xff, (value >> 8) & 0xff);
  const pushText = (text: string) => {
    for (let i = 0; i < text.length; i++) push(text.charCodeAt(i));
  };

  pushText('GIF89a');
  pushShort(width);
  pushShort(height);
  const sizeBits = [2, 4, 8, 16, 32, 64, 128, 256].indexOf(paletteSize);
  push(0xf0 | Math.max(0, sizeBits));
  push(0, 0);
  for (let i = 0; i < paletteSize; i++) {
    const color = palette[i] ?? 0;
    push((color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff);
  }
  // NETSCAPE2.0 looping extension, emitted only when the GIF loops forever (count 0).
  if (loop) {
    push(0x21, 0xff, 11);
    pushText('NETSCAPE2.0');
    push(3, 1);
    pushShort(0);
    push(0);
  }

  const delay = Math.min(65535, Math.max(2, delayCs));
  for (const frame of frames) {
    push(0x21, 0xf9, 4, 0);
    pushShort(delay);
    push(0, 0);
    push(0x2c);
    pushShort(0);
    pushShort(0);
    pushShort(frame.width);
    pushShort(frame.height);
    push(0);
    const indices = indexFrame(frame, lookup, palette);
    for (const chunk of lzw(indices, minCodeSizeFor(paletteSize))) push(chunk);
  }
  push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}

/* ── palette ──────────────────────────────────────────────────────────── */

function buildPalette(frames: readonly GifFrame[]): number[] {
  const histogram = new Map<number, number>();
  let sampled = 0;
  for (const frame of frames) {
    const pixelCount = frame.width * frame.height;
    const step = Math.max(1, Math.floor(pixelCount / 4096));
    for (let p = 0; p < pixelCount && sampled < MAX_SAMPLES * 4; p += step) {
      const offset = p * 4;
      if (frame.rgba[offset + 3] < 128) continue;
      const rgb =
        ((frame.rgba[offset] & 0xff) << 16) |
        ((frame.rgba[offset + 1] & 0xff) << 8) |
        (frame.rgba[offset + 2] & 0xff);
      histogram.set(rgb, (histogram.get(rgb) ?? 0) + 1);
      sampled++;
    }
  }
  if (!histogram.size) return [0];
  if (histogram.size <= 256) {
    return [...histogram.entries()].sort((a, b) => b[1] - a[1]).map(([color]) => color);
  }
  return medianCut(histogram);
}

interface Box {
  colors: number[];
}

function channelRange(colors: readonly number[]): { range: number; channel: number } {
  let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
  for (const c of colors) {
    const r = (c >> 16) & 0xff, g = (c >> 8) & 0xff, b = c & 0xff;
    rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
    gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
    bMin = Math.min(bMin, b); bMax = Math.max(bMax, b);
  }
  const rr = rMax - rMin, gg = gMax - gMin, bb = bMax - bMin;
  if (rr >= gg && rr >= bb) return { range: rr, channel: 16 };
  if (gg >= bb) return { range: gg, channel: 8 };
  return { range: bb, channel: 0 };
}

function medianCut(histogram: Map<number, number>): number[] {
  const boxes: Box[] = [{ colors: [...histogram.keys()] }];
  while (boxes.length < 256) {
    let candidate: Box | null = null;
    let bestRange = -1;
    for (const box of boxes) {
      if (box.colors.length < 2) continue;
      const { range } = channelRange(box.colors);
      if (range > bestRange) { bestRange = range; candidate = box; }
    }
    if (!candidate) break;
    boxes.splice(boxes.indexOf(candidate), 1);
    const { channel } = channelRange(candidate.colors);
    const sorted = [...candidate.colors].sort((a, b) => ((a >> channel) & 0xff) - ((b >> channel) & 0xff));
    const mid = Math.floor(sorted.length / 2);
    boxes.push({ colors: sorted.slice(0, mid) }, { colors: sorted.slice(mid) });
  }
  return boxes.map((box) => {
    let r = 0, g = 0, b = 0, total = 0;
    for (const color of box.colors) {
      const weight = histogram.get(color) ?? 1;
      r += ((color >> 16) & 0xff) * weight;
      g += ((color >> 8) & 0xff) * weight;
      b += (color & 0xff) * weight;
      total += weight;
    }
    if (!total) return 0;
    return ((Math.round(r / total) & 0xff) << 16) | ((Math.round(g / total) & 0xff) << 8) | (Math.round(b / total) & 0xff);
  });
}

function indexFrame(frame: GifFrame, lookup: Map<number, number>, palette: readonly number[]): Uint8Array {
  const count = frame.width * frame.height;
  const indices = new Uint8Array(count);
  for (let p = 0; p < count; p++) {
    const offset = p * 4;
    const rgb =
      ((frame.rgba[offset] & 0xff) << 16) |
      ((frame.rgba[offset + 1] & 0xff) << 8) |
      (frame.rgba[offset + 2] & 0xff);
    indices[p] = lookup.get(rgb) ?? nearest(palette, rgb);
  }
  return indices;
}

function nearest(palette: readonly number[], rgb: number): number {
  const r = (rgb >> 16) & 0xff, g = (rgb >> 8) & 0xff, b = rgb & 0xff;
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i];
    const dr = r - ((c >> 16) & 0xff);
    const dg = g - ((c >> 8) & 0xff);
    const db = b - (c & 0xff);
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) { bestDistance = distance; best = i; if (distance === 0) break; }
  }
  return best;
}

function paletteSizeFor(count: number): number {
  let size = 2;
  while (size < count && size < 256) size *= 2;
  return size;
}

function minCodeSizeFor(paletteSize: number): number {
  if (paletteSize <= 4) return 2;
  if (paletteSize <= 16) return 4;
  if (paletteSize <= 64) return 6;
  return 8;
}

/* ── LZW ──────────────────────────────────────────────────────────────── */

function* lzw(indices: Uint8Array, minCodeSize: number): Generator<number> {
  yield minCodeSize;
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const dictionary = new Map<number, number>();
  let accumulator = 0;
  let bits = 0;
  const block: number[] = [];

  function* emit(code: number): Generator<number> {
    accumulator |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      block.push(accumulator & 0xff);
      accumulator >>= 8;
      bits -= 8;
      if (block.length === 255) {
        yield block.length;
        yield* block;
        block.length = 0;
      }
    }
  }

  yield* emit(clearCode);
  if (indices.length) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const pixel = indices[i];
      const key = (prefix << 8) | pixel;
      const existing = dictionary.get(key);
      if (existing !== undefined) {
        prefix = existing;
      } else {
        yield* emit(prefix);
        dictionary.set(key, nextCode++);
        if (nextCode - 1 === 1 << codeSize && codeSize < 12) codeSize++;
        if (nextCode >= 4096) {
          yield* emit(clearCode);
          dictionary.clear();
          nextCode = eoiCode + 1;
          codeSize = minCodeSize + 1;
        }
        prefix = pixel;
      }
    }
    yield* emit(prefix);
  }
  yield* emit(eoiCode);
  if (bits > 0) block.push(accumulator & 0xff);
  if (block.length) {
    yield block.length;
    yield* block;
  }
  yield 0;
}
