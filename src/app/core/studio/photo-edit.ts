import type { TranslationKey } from '../../i18n/translations/en';
/**
 * Photo edit state and the pure maths around it.
 *
 * Nothing here touches a canvas or the DOM: the preview and the export both render the
 * same state through `renderPhoto`, and the numbers can be unit-tested on Node.
 */

export type PhotoFilterId = 'none' | 'vivid' | 'warm' | 'cool' | 'mono' | 'fade' | 'film' | 'soft';

export type AspectRatioId = 'original' | '1:1' | '4:5' | '9:16' | '16:9' | '3:4';

export interface AspectPreset {
  readonly id: AspectRatioId;
  /** width / height; `null` follows the source image. */
  readonly ratio: number | null;
}

export const ASPECT_PRESETS: readonly AspectPreset[] = [
  { id: 'original', ratio: null },
  { id: '1:1', ratio: 1 },
  { id: '4:5', ratio: 4 / 5 },
  { id: '9:16', ratio: 9 / 16 },
  { id: '16:9', ratio: 16 / 9 },
  { id: '3:4', ratio: 3 / 4 },
];

/** Every adjustment is a signed amount so "reset one control" is just setting 0. */
export interface PhotoAdjustments {
  readonly brightness: number;
  readonly contrast: number;
  readonly saturation: number;
  readonly exposure: number;
  readonly warmth: number;
  readonly sharpness: number;
  readonly grayscale: number;
  readonly blur: number;
}

export interface PhotoTransform {
  readonly rotate: 0 | 90 | 180 | 270;
  readonly flipX: boolean;
  readonly flipY: boolean;
  /**
   * Crop box in *oriented* pixels (after rotation/flip), or `null` for the full frame.
   * Storing it post-rotation means the crop overlay always matches what is on screen.
   */
  readonly crop: CropBox | null;
}

export interface CropBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PhotoEditState {
  readonly adjustments: PhotoAdjustments;
  readonly filter: PhotoFilterId;
  readonly transform: PhotoTransform;
  readonly aspect: AspectRatioId;
}

export const NEUTRAL_ADJUSTMENTS: PhotoAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  warmth: 0,
  sharpness: 0,
  grayscale: 0,
  blur: 0,
};

export const DEFAULT_PHOTO_EDIT: PhotoEditState = {
  adjustments: NEUTRAL_ADJUSTMENTS,
  filter: 'none',
  transform: { rotate: 0, flipX: false, flipY: false, crop: null },
  aspect: 'original',
};

export interface AdjustmentControl {
  readonly key: keyof PhotoAdjustments;
  readonly labelKey: TranslationKey;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const ADJUSTMENT_CONTROLS: readonly AdjustmentControl[] = [
  { key: 'brightness', labelKey: 'editor.adjust.brightness', min: -100, max: 100, step: 1 },
  { key: 'contrast', labelKey: 'editor.adjust.contrast', min: -100, max: 100, step: 1 },
  { key: 'saturation', labelKey: 'editor.adjust.saturation', min: -100, max: 100, step: 1 },
  { key: 'exposure', labelKey: 'editor.adjust.exposure', min: -100, max: 100, step: 1 },
  { key: 'warmth', labelKey: 'editor.adjust.warmth', min: -100, max: 100, step: 1 },
  { key: 'sharpness', labelKey: 'editor.adjust.sharpness', min: 0, max: 100, step: 1 },
  { key: 'blur', labelKey: 'editor.adjust.blur', min: 0, max: 100, step: 1 },
];

export interface PhotoFilterPreset {
  readonly id: PhotoFilterId;
  readonly labelKey: TranslationKey;
  readonly adjustments: Partial<PhotoAdjustments>;
}

export const PHOTO_FILTERS: readonly PhotoFilterPreset[] = [
  { id: 'none', labelKey: 'editor.filter.none', adjustments: {} },
  {
    id: 'vivid',
    labelKey: 'editor.filter.vivid',
    adjustments: { saturation: 28, contrast: 14, brightness: 4 },
  },
  {
    id: 'warm',
    labelKey: 'editor.filter.warm',
    adjustments: { warmth: 42, saturation: 10, brightness: 4 },
  },
  {
    id: 'cool',
    labelKey: 'editor.filter.cool',
    adjustments: { warmth: -38, saturation: -6, contrast: 8 },
  },
  {
    id: 'mono',
    labelKey: 'editor.filter.mono',
    adjustments: { grayscale: 100, contrast: 18 },
  },
  {
    id: 'fade',
    labelKey: 'editor.filter.fade',
    adjustments: { contrast: -18, brightness: 10, saturation: -16 },
  },
  {
    id: 'film',
    labelKey: 'editor.filter.film',
    adjustments: { contrast: 22, saturation: -12, warmth: 16, brightness: -4 },
  },
  {
    id: 'soft',
    labelKey: 'editor.filter.soft',
    adjustments: { blur: 6, brightness: 6, contrast: -6 },
  },
];

export function adjustmentsForFilter(id: PhotoFilterId): PhotoAdjustments {
  const preset = PHOTO_FILTERS.find((entry) => entry.id === id);
  return { ...NEUTRAL_ADJUSTMENTS, ...preset?.adjustments };
}

export function isNeutral(adjustments: PhotoAdjustments): boolean {
  return ADJUSTMENT_CONTROLS.every((control) => adjustments[control.key] === 0);
}

export function hasEdits(state: PhotoEditState): boolean {
  return (
    !isNeutral(state.adjustments) ||
    state.filter !== 'none' ||
    state.transform.rotate !== 0 ||
    state.transform.flipX ||
    state.transform.flipY ||
    state.transform.crop !== null ||
    state.aspect !== 'original'
  );
}

/**
 * Maps the edit state onto a CSS filter chain — the same string is used by the live
 * preview (`ctx.filter`) and by the export, so what you see is what you get.
 */
export function filterChain(state: PhotoEditState): string {
  const a = state.adjustments;
  const brightness = clamp(1 + (a.brightness / 100) * 0.6 + (a.exposure / 100) * 0.4, 0.2, 2.4);
  const contrast = clamp(1 + (a.contrast / 100) * 0.8, 0.2, 2);
  const saturation = clamp(1 + (a.saturation / 100) * 0.9, 0, 2.4);
  const grey = clamp(a.grayscale / 100, 0, 1);
  const blur = Math.max(0, (a.blur / 100) * 12);
  // Warmth has no CSS primitive; sepia is the closest honest stand-in and pairs with hue.
  const sepia = clamp(Math.abs(a.warmth) / 100, 0, 1) * (a.warmth >= 0 ? 0.55 : 0);
  const hue = a.warmth < 0 ? -12 : 0;

  return [
    `brightness(${round(brightness)})`,
    `contrast(${round(contrast)})`,
    `saturate(${round(saturation)})`,
    sepia > 0 ? `sepia(${round(sepia)})` : '',
    grey > 0 ? `grayscale(${round(grey)})` : '',
    hue !== 0 ? `hue-rotate(${hue}deg)` : '',
    blur > 0 ? `blur(${round(blur)}px)` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Crop box for a source image in the chosen aspect ratio, centred on the original crop. */
export function cropForAspect(
  width: number,
  height: number,
  aspect: AspectRatioId,
): CropBox | null {
  const preset = ASPECT_PRESETS.find((entry) => entry.id === aspect);
  if (!preset?.ratio) return null;
  const current = width / height;
  if (Math.abs(current - preset.ratio) < 0.001) return null;
  if (current > preset.ratio) {
    const cropWidth = height * preset.ratio;
    return { x: (width - cropWidth) / 2, y: 0, width: cropWidth, height };
  }
  const cropHeight = width / preset.ratio;
  return { x: 0, y: (height - cropHeight) / 2, width, height: cropHeight };
}

/** Size of the image after rotation/flip, before cropping. */
export function orientedSize(
  width: number,
  height: number,
  rotate: number,
): { width: number; height: number } {
  const quarter = rotate === 90 || rotate === 270;
  return {
    width: Math.max(1, Math.round(quarter ? height : width)),
    height: Math.max(1, Math.round(quarter ? width : height)),
  };
}

/**
 * The crop actually applied: an explicit crop wins, otherwise the aspect preset.
 * Coordinates are in the oriented frame (see `PhotoTransform.crop`).
 */
export function effectiveCrop(
  width: number,
  height: number,
  state: PhotoEditState,
): CropBox {
  const oriented = orientedSize(width, height, state.transform.rotate);
  const crop =
    state.transform.crop ??
    cropForAspect(oriented.width, oriented.height, state.aspect) ??
    { x: 0, y: 0, width: oriented.width, height: oriented.height };
  return clampCrop(crop, oriented.width, oriented.height);
}

export function clampCrop(crop: CropBox, width: number, height: number): CropBox {
  const x = Math.min(Math.max(0, crop.x), width - 1);
  const y = Math.min(Math.max(0, crop.y), height - 1);
  return {
    x,
    y,
    width: Math.max(1, Math.min(crop.width, width - x)),
    height: Math.max(1, Math.min(crop.height, height - y)),
  };
}

/**
 * Fits a requested size inside the source without upscaling.
 * Returns the requested size only when it is smaller than the original.
 */
export function clampToSource(
  requestedWidth: number,
  requestedHeight: number,
  sourceWidth: number,
  sourceHeight: number,
): { width: number; height: number; upscaleBlocked: boolean } {
  const ratio = Math.min(sourceWidth / requestedWidth, sourceHeight / requestedHeight, 1);
  const width = Math.max(1, Math.round(requestedWidth * ratio));
  const height = Math.max(1, Math.round(requestedHeight * ratio));
  return { width, height, upscaleBlocked: ratio < 1 };
}

export function fitWithin(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const scale = Math.min(maxWidth / width, maxHeight / height, 1);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function mergeAdjustments(
  base: PhotoAdjustments,
  patch: Partial<PhotoAdjustments>,
): PhotoAdjustments {
  return { ...base, ...patch };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
