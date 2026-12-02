/**
 * Collage layouts in normalised space (0…1), so one layout works at every output size and
 * aspect ratio. Frames never overlap; the renderer insets each frame by the spacing value.
 */

export interface CollageFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CollageLayout {
  readonly id: string;
  readonly count: number;
  readonly frames: readonly CollageFrame[];
}

const row = (count: number): CollageFrame[] =>
  Array.from({ length: count }, (_, index) => ({
    x: index / count,
    y: 0,
    w: 1 / count,
    h: 1,
  }));

const column = (count: number): CollageFrame[] =>
  Array.from({ length: count }, (_, index) => ({
    x: 0,
    y: index / count,
    w: 1,
    h: 1 / count,
  }));

const grid = (cols: number, rows: number): CollageFrame[] => {
  const frames: CollageFrame[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      frames.push({ x: c / cols, y: r / rows, w: 1 / cols, h: 1 / rows });
    }
  }
  return frames;
};

export const COLLAGE_LAYOUTS: readonly CollageLayout[] = [
  { id: 'split-h-2', count: 2, frames: row(2) },
  { id: 'split-v-2', count: 2, frames: column(2) },
  { id: 'hero-3', count: 3, frames: [
    { x: 0, y: 0, w: 1, h: 0.6 },
    { x: 0, y: 0.6, w: 0.5, h: 0.4 },
    { x: 0.5, y: 0.6, w: 0.5, h: 0.4 },
  ] },
  { id: 'rows-3', count: 3, frames: column(3) },
  { id: 'grid-4', count: 4, frames: grid(2, 2) },
  { id: 'rows-4', count: 4, frames: column(4) },
  { id: 'hero-4', count: 4, frames: [
    { x: 0, y: 0, w: 0.62, h: 1 },
    { x: 0.62, y: 0, w: 0.38, h: 0.3333 },
    { x: 0.62, y: 0.3333, w: 0.38, h: 0.3333 },
    { x: 0.62, y: 0.6667, w: 0.38, h: 0.3333 },
  ] },
  { id: 'hero-5', count: 5, frames: [
    { x: 0, y: 0, w: 1, h: 0.5 },
    { x: 0, y: 0.5, w: 0.3333, h: 0.5 },
    { x: 0.3333, y: 0.5, w: 0.3333, h: 0.5 },
    { x: 0.6667, y: 0.5, w: 0.3333, h: 0.25 },
    { x: 0.6667, y: 0.75, w: 0.3333, h: 0.25 },
  ] },
  { id: 'grid-3x2', count: 6, frames: grid(3, 2) },
  { id: 'grid-2x3', count: 6, frames: grid(2, 3) },
  { id: 'hero-7', count: 7, frames: [
    { x: 0, y: 0, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0, w: 0.25, h: 0.25 },
    { x: 0.75, y: 0, w: 0.25, h: 0.25 },
    { x: 0.5, y: 0.25, w: 0.25, h: 0.25 },
    { x: 0.75, y: 0.25, w: 0.25, h: 0.25 },
    { x: 0, y: 0.5, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
  ] },
  { id: 'grid-4x2', count: 8, frames: grid(4, 2) },
  { id: 'grid-3x3', count: 9, frames: grid(3, 3) },
];

export const MIN_COLLAGE = 2;
export const MAX_COLLAGE = 9;

export function layoutsFor(count: number): readonly CollageLayout[] {
  return COLLAGE_LAYOUTS.filter((layout) => layout.count === count);
}

export function defaultLayout(count: number): CollageLayout {
  const layouts = layoutsFor(count);
  if (layouts.length) return layouts[0];
  const safe = Math.min(MAX_COLLAGE, Math.max(MIN_COLLAGE, Math.round(count)));
  return COLLAGE_LAYOUTS.find((layout) => layout.count === safe) ?? COLLAGE_LAYOUTS[0];
}

export function layoutById(id: string): CollageLayout | undefined {
  return COLLAGE_LAYOUTS.find((layout) => layout.id === id);
}

/**
 * Converts a normalised frame into pixels, inset by half the spacing on the outer edges so
 * the gap between two frames is exactly `spacing` and the collage keeps a clean border.
 */
export function frameRect(
  frame: CollageFrame,
  width: number,
  height: number,
  spacing: number,
): { x: number; y: number; width: number; height: number } {
  const inset = spacing / 2;
  const px = frame.x * width;
  const py = frame.y * height;
  const pw = frame.w * width;
  const ph = frame.h * height;
  return {
    x: px + inset,
    y: py + inset,
    width: Math.max(1, pw - spacing),
    height: Math.max(1, ph - spacing),
  };
}

/**
 * Source crop for `cover` fit, biased by the user's pan offsets (−1…1 per axis).
 * Keeps the drawn image undistorted and inside the frame.
 */
export function coverCrop(
  imageWidth: number,
  imageHeight: number,
  frameWidth: number,
  frameHeight: number,
  offsetX = 0,
  offsetY = 0,
  zoom = 1,
): { sx: number; sy: number; sw: number; sh: number } {
  const frameRatio = frameWidth / frameHeight;
  const imageRatio = imageWidth / imageHeight;
  const safeZoom = Math.max(1, Math.min(4, zoom));
  let sw = imageWidth;
  let sh = imageHeight;
  if (imageRatio > frameRatio) {
    sw = imageHeight * frameRatio;
  } else {
    sh = imageWidth / frameRatio;
  }
  sw /= safeZoom;
  sh /= safeZoom;
  const maxX = imageWidth - sw;
  const maxY = imageHeight - sh;
  const sx = Math.min(maxX, Math.max(0, (imageWidth - sw) / 2 + offsetX * (maxX / 2)));
  const sy = Math.min(maxY, Math.max(0, (imageHeight - sh) / 2 + offsetY * (maxY / 2)));
  return { sx, sy, sw, sh };
}
