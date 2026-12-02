/**
 * Media facts without a library: a minimal JPEG/EXIF reader plus geometry and size helpers.
 *
 * The point is honesty — a browser cannot report a video's frame rate or its audio track, so
 * those fields come back as `null` and the UI prints "not available" instead of a guess.
 */

export interface ExifFacts {
  readonly make?: string;
  readonly model?: string;
  readonly dateTime?: string;
  readonly orientation?: number;
  readonly iso?: number;
  readonly fNumber?: number;
  readonly exposureTime?: string;
  readonly focalLength?: number;
}

export const EMPTY_EXIF: ExifFacts = {};

/** Reads the first APP1/TIFF block of a JPEG. Returns `{}` for PNG/WEBP or broken files. */
export function readExif(bytes: Uint8Array): ExifFacts {
  try {
    if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return EMPTY_EXIF;
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (marker === 0xe1) {
        const start = offset + 4;
        const header = String.fromCharCode(...bytes.subarray(start, start + 6));
        if (header === 'Exif\u0000\u0000') return parseTiff(bytes, start + 6);
      }
      offset += 2 + length;
    }
  } catch {
    return EMPTY_EXIF;
  }
  return EMPTY_EXIF;
}

function parseTiff(bytes: Uint8Array, base: number): ExifFacts {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const little = bytes[base] === 0x49;
  const read16 = (position: number): number => view.getUint16(position, little);
  const read32 = (position: number): number => view.getUint32(position, little);

  if (read16(base + 2) !== 0x002a) return EMPTY_EXIF;
  const ifd0 = base + read32(base + 4);
  const facts: Record<string, string | number> = {};
  let exifPointer = 0;

  const readEntry = (position: number): { tag: number; type: number; count: number; valueOffset: number } => ({
    tag: read16(position),
    type: read16(position + 2),
    count: read32(position + 4),
    valueOffset: position + 8,
  });

  const ascii = (entry: { count: number; valueOffset: number }): string => {
    const start = entry.count > 4 ? base + read32(entry.valueOffset) : entry.valueOffset;
    let text = '';
    for (let index = 0; index < entry.count; index += 1) {
      const code = bytes[start + index];
      if (!code) break;
      text += String.fromCharCode(code);
    }
    return text.trim();
  };

  const rational = (entry: { valueOffset: number }): number => {
    const start = base + read32(entry.valueOffset);
    const numerator = read32(start);
    const denominator = read32(start + 4);
    return denominator ? numerator / denominator : 0;
  };

  const count = read16(ifd0);
  for (let index = 0; index < count; index += 1) {
    const entry = readEntry(ifd0 + 2 + index * 12);
    switch (entry.tag) {
      case 0x010f:
        facts['make'] = ascii(entry);
        break;
      case 0x0110:
        facts['model'] = ascii(entry);
        break;
      case 0x0112:
        facts['orientation'] = read16(entry.valueOffset);
        break;
      case 0x0132:
        facts['dateTime'] = ascii(entry);
        break;
      case 0x8769:
        exifPointer = base + read32(entry.valueOffset);
        break;
      default:
        break;
    }
  }

  if (exifPointer) {
    const exifCount = read16(exifPointer);
    for (let index = 0; index < exifCount; index += 1) {
      const entry = readEntry(exifPointer + 2 + index * 12);
      switch (entry.tag) {
        case 0x8827:
          facts['iso'] = read16(entry.valueOffset);
          break;
        case 0x829d:
          facts['fNumber'] = rational(entry);
          break;
        case 0x829a:
          facts['exposureTime'] = formatExposure(rational(entry));
          break;
        case 0x920a:
          facts['focalLength'] = rational(entry);
          break;
        default:
          break;
      }
    }
  }

  return facts as ExifFacts;
}

function formatExposure(seconds: number): string {
  if (!seconds) return '';
  if (seconds >= 1) return `${Math.round(seconds * 10) / 10}s`;
  return `1/${Math.round(1 / seconds)}s`;
}

/** "1080 × 1920 · 9:16". */
export function aspectRatio(width: number, height: number): string {
  if (!width || !height) return '';
  const divisor = gcd(Math.round(width), Math.round(height)) || 1;
  const w = Math.round(width / divisor);
  const h = Math.round(height / divisor);
  // Very large co-prime pairs are noise (e.g. 4032:3024 → 4:3 is nicer); normalise to a
  // friendly ratio when we are within 1 % of a common one.
  const common: readonly [number, number][] = [
    [1, 1], [4, 3], [3, 2], [16, 9], [9, 16], [3, 4], [2, 3], [4, 5], [5, 4], [21, 9], [9, 21],
  ];
  const actual = width / height;
  for (const [cw, ch] of common) {
    if (Math.abs(actual - cw / ch) / (cw / ch) < 0.012) return `${cw}:${ch}`;
  }
  return w > 40 || h > 40 ? `${(Math.round(actual * 100) / 100).toString()}:1` : `${w}:${h}`;
}

export function megapixels(width: number, height: number): number {
  return Math.round(((width * height) / 1_000_000) * 10) / 10;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** Dominant colour bucket, from a sampled RGBA buffer — enough for "warm/cool" detail. */
export function dominantColour(data: Uint8ClampedArray | readonly number[]): { hex: string; label: string } {
  let r = 0;
  let g = 0;
  let b = 0;
  let samples = 0;
  const step = Math.max(4, Math.floor(data.length / 4000) * 4);
  for (let offset = 0; offset < data.length - 3; offset += step) {
    r += data[offset];
    g += data[offset + 1];
    b += data[offset + 2];
    samples += 1;
  }
  if (!samples) return { hex: '#000000', label: 'neutral' };
  return {
    hex: `#${[r / samples, g / samples, b / samples]
      .map((value) => Math.round(value).toString(16).padStart(2, '0'))
      .join('')}`,
    label: toneLabel(r / samples, g / samples, b / samples),
  };
}

function toneLabel(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 18) return 'neutral';
  if (r >= g && r >= b) return 'warm';
  if (b >= r && b >= g) return 'cool';
  return 'green';
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    [x, y] = [y, x % y];
  }
  return x;
}
