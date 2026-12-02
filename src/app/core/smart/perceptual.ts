/**
 * Hashing helpers for the media-information tool.
 *
 * Two different questions are answered by two different tools:
 *  - **Exact duplicates** need a cryptographic digest of the bytes (SHA-256).
 *  - **Similar images** need a perceptual hash that survives re-encoding and small crops.
 *
 * Nothing here modifies or uploads anything; both hashes are computed locally.
 */

type Pixels = Uint8ClampedArray<ArrayBufferLike>;

const DHASH_SIZE = 9;

/** SHA-256 of the raw bytes, lower-case hex. Uses WebCrypto (browser + Node 18+). */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('SHA-256 is not available in this environment');
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Difference hash: one bit per horizontal neighbour comparison on a 9×8 greyscale
 * thumbnail. 64 bits are enough to spot near-identical images without false positives
 * from a simple recolour.
 */
export function dHash(pixels: Pixels | readonly number[], width: number, height: number): string {
  const grey = toGreyGrid(pixels, width, height, DHASH_SIZE, DHASH_SIZE - 1);
  let bits = '';
  for (let y = 0; y < DHASH_SIZE - 1; y += 1) {
    for (let x = 0; x < DHASH_SIZE - 1; x += 1) {
      const left = grey[y * DHASH_SIZE + x];
      const right = grey[y * DHASH_SIZE + x + 1];
      bits += left > right ? '1' : '0';
    }
  }
  return bitsToHex(bits);
}

/** Average hash, kept as a second opinion for flat/poster images. */
export function aHash(pixels: Pixels | readonly number[], width: number, height: number): string {
  const size = 8;
  const grey = toGreyGrid(pixels, width, height, size, size);
  const mean = grey.reduce((sum, value) => sum + value, 0) / grey.length;
  return bitsToHex(grey.map((value) => (value >= mean ? '1' : '0')).join(''));
}

/** Number of differing bits between two equal-length hex hashes. */
export function hammingDistance(a: string, b: string): number {
  if (a.length !== b.length) return Math.max(a.length, b.length) * 4;
  let distance = 0;
  for (let index = 0; index < a.length; index += 1) {
    let xor = parseInt(a[index], 16) ^ parseInt(b[index], 16);
    while (xor) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

/** 0 = different, 1 = identical. A distance of ≤ 8 bits reads as "similar" for dHash. */
export function similarity(a: string, b: string): number {
  const bits = Math.min(a.length, b.length) * 4;
  if (!bits) return 0;
  return Math.max(0, 1 - hammingDistance(a, b) / bits);
}

export function areSimilar(a: string, b: string, tolerance = 8): boolean {
  return hammingDistance(a, b) <= tolerance;
}

/** Rough byte thresholds used to flag oversized media in the information tool. */
export type SizeVerdict = 'ok' | 'large' | 'oversized';

export function sizeVerdict(bytes: number, kind: 'image' | 'video'): SizeVerdict {
  const large = kind === 'image' ? 8 * 1024 * 1024 : 128 * 1024 * 1024;
  const oversized = kind === 'image' ? 20 * 1024 * 1024 : 512 * 1024 * 1024;
  if (bytes >= oversized) return 'oversized';
  if (bytes >= large) return 'large';
  return 'ok';
}

/** Bytes-per-pixel is a better "undersized/crushed" signal than raw size for photos. */
export function bitsPerPixel(bytes: number, width: number, height: number): number {
  const pixels = Math.max(1, width * height);
  return (bytes * 8) / pixels;
}

function toGreyGrid(
  pixels: Pixels | readonly number[],
  width: number,
  height: number,
  columns: number,
  rows: number,
): number[] {
  const grid: number[] = new Array(columns * rows).fill(0);
  const counts: number[] = new Array(columns * rows).fill(0);
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  for (let y = 0; y < safeHeight; y += 1) {
    const row = Math.min(rows - 1, Math.floor((y * rows) / safeHeight));
    for (let x = 0; x < safeWidth; x += 1) {
      const column = Math.min(columns - 1, Math.floor((x * columns) / safeWidth));
      const offset = (y * safeWidth + x) * 4;
      const luma = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
      const slot = row * columns + column;
      grid[slot] += luma;
      counts[slot] += 1;
    }
  }
  return grid.map((sum, index) => (counts[index] ? sum / counts[index] : 0));
}

function bitsToHex(bits: string): string {
  let hex = '';
  for (let index = 0; index < bits.length; index += 4) {
    hex += parseInt(bits.slice(index, index + 4).padEnd(4, '0'), 2).toString(16);
  }
  return hex;
}
