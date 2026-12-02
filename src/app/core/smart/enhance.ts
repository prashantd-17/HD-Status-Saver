/**
 * Classical image enhancement.
 *
 * No model, no service: histogram analysis plus the standard tone/saturation/sharpen
 * operators, all deterministic and testable. This deliberately does **not** invent
 * detail — a 400 px photo stays a 400 px photo, and the UI says so.
 *
 * Everything is a pure function over RGBA bytes so the same code runs on the canvas in the
 * browser, in the Android WebView, and in the Node test suite.
 */

/**
 * Byte view shared by canvas `ImageData` and plain arrays. The explicit parameter keeps
 * TypeScript 5.9's typed-array generics happy without pinning callers to one buffer kind.
 */
export type Pixels = Uint8ClampedArray<ArrayBufferLike>;

export interface RgbaImage {
  readonly data: Pixels;
  readonly width: number;
  readonly height: number;
}

export interface EnhanceSettings {
  /** Levels stretch using the measured black/white points. */
  readonly autoLevels: boolean;
  /** −100…100 tone offset. */
  readonly brightness: number;
  /** −100…100 S-curve strength. */
  readonly contrast: number;
  /** −100…100 chroma multiplier around the luma. */
  readonly saturation: number;
  /** −100…100 stops of exposure (2^v). */
  readonly exposure: number;
  /** 0…100 unsharp-mask amount. */
  readonly sharpen: number;
  /** 0…100 3×3 smoothing amount, for sensor noise and JPEG speckle. */
  readonly denoise: number;
}

export const NEUTRAL_ENHANCE: EnhanceSettings = {
  autoLevels: false,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  sharpen: 0,
  denoise: 0,
};

export interface ImageStats {
  readonly meanLuma: number;
  readonly blackPoint: number;
  readonly whitePoint: number;
  readonly meanSaturation: number;
  readonly contrast: number;
  readonly clippedHighlights: number;
  readonly clippedShadows: number;
}

/** Histogram-based analysis of one frame. Pixels are sampled for speed on huge images. */
export function analyseImage(image: RgbaImage): ImageStats {
  const { data } = image;
  const histogram = new Uint32Array(256);
  let lumaSum = 0;
  let saturationSum = 0;
  let count = 0;
  const step = Math.max(4, Math.floor(data.length / (256 * 1024)) * 4);

  for (let offset = 0; offset < data.length; offset += step) {
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    histogram[luma] += 1;
    lumaSum += luma;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    saturationSum += max === 0 ? 0 : (max - min) / max;
    count += 1;
  }

  const total = Math.max(1, count);
  const meanLuma = lumaSum / total;
  const meanSaturation = saturationSum / total;

  // Ignore the outer 0.5 % so a handful of specular pixels cannot redefine the range.
  const floor = Math.max(1, Math.round(total * 0.005));
  let accumulated = 0;
  let blackPoint = 0;
  let whitePoint = 255;
  for (let value = 0; value < 256; value += 1) {
    accumulated += histogram[value];
    if (accumulated >= floor) {
      blackPoint = value;
      break;
    }
  }
  accumulated = 0;
  for (let value = 255; value >= 0; value -= 1) {
    accumulated += histogram[value];
    if (accumulated >= floor) {
      whitePoint = value;
      break;
    }
  }
  if (whitePoint <= blackPoint) {
    blackPoint = 0;
    whitePoint = 255;
  }

  let variance = 0;
  for (let value = 0; value < 256; value += 1) {
    const delta = value - meanLuma;
    variance += delta * delta * histogram[value];
  }
  const contrast = Math.sqrt(variance / total);

  return {
    meanLuma,
    blackPoint,
    whitePoint,
    meanSaturation,
    contrast,
    clippedHighlights: histogram[255] / total,
    clippedShadows: histogram[0] / total,
  };
}

/**
 * Turns measurements into a starting point the user can then correct by hand.
 * Kept conservative: it fixes exposure and flat contrast, it does not "beautify".
 */
export function autoSettings(stats: ImageStats): EnhanceSettings {
  const exposure = stats.meanLuma < 96 ? Math.min(35, (110 - stats.meanLuma) * 0.45) : stats.meanLuma > 176 ? -Math.min(25, (stats.meanLuma - 170) * 0.4) : 0;
  const contrast = stats.contrast < 42 ? Math.min(35, (52 - stats.contrast) * 0.8) : 0;
  const saturation = stats.meanSaturation < 0.16 ? Math.min(28, (0.22 - stats.meanSaturation) * 160) : 0;
  return {
    ...NEUTRAL_ENHANCE,
    autoLevels: stats.whitePoint - stats.blackPoint > 24,
    brightness: Math.round(exposure * 0.35),
    contrast: Math.round(contrast),
    saturation: Math.round(saturation),
    exposure: Math.round(exposure),
    sharpen: 22,
    denoise: stats.contrast > 60 ? 12 : 0,
  };
}

export function hasEnhancement(settings: EnhanceSettings): boolean {
  return (
    settings.autoLevels ||
    settings.brightness !== 0 ||
    settings.contrast !== 0 ||
    settings.saturation !== 0 ||
    settings.exposure !== 0 ||
    settings.sharpen !== 0 ||
    settings.denoise !== 0
  );
}

/** Applies the pipeline to a copy of the pixels; the input is never mutated. */
export function applyEnhance(image: RgbaImage, settings: EnhanceSettings, stats?: ImageStats): RgbaImage {
  const source: Pixels = new Uint8ClampedArray(image.data);
  let output: Pixels = source;

  if (settings.autoLevels) {
    const measured = stats ?? analyseImage(image);
    output = stretchLevels(output, measured.blackPoint, measured.whitePoint);
  }
  if (settings.denoise > 0) {
    output = blend(output, boxBlur(output, image.width, image.height, 1), Math.min(1, settings.denoise / 140));
  }
  if (settings.exposure !== 0) {
    const factor = Math.pow(2, settings.exposure / 100);
    output = mapChannels(output, (value) => value * factor);
  }
  if (settings.brightness !== 0) {
    const offset = (settings.brightness / 100) * 64;
    output = mapChannels(output, (value) => value + offset);
  }
  if (settings.contrast !== 0) {
    const factor = settings.contrast >= 0 ? 1 + settings.contrast / 60 : 1 + settings.contrast / 160;
    output = mapChannels(output, (value) => (value - 128) * factor + 128);
  }
  if (settings.saturation !== 0) {
    output = adjustSaturation(output, settings.saturation);
  }
  if (settings.sharpen > 0) {
    const blurred = boxBlur(output, image.width, image.height, 1);
    output = unsharpMask(output, blurred, Math.min(1.4, settings.sharpen / 70));
  }

  return { data: output, width: image.width, height: image.height };
}

function stretchLevels(data: Pixels, black: number, white: number): Pixels {
  const span = Math.max(1, white - black);
  const lut = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) {
    lut[value] = ((value - black) / span) * 255;
  }
  const output = new Uint8ClampedArray(data.length);
  for (let offset = 0; offset < data.length; offset += 4) {
    output[offset] = lut[data[offset]];
    output[offset + 1] = lut[data[offset + 1]];
    output[offset + 2] = lut[data[offset + 2]];
    output[offset + 3] = data[offset + 3];
  }
  return output;
}

function mapChannels(data: Pixels, transform: (value: number) => number): Pixels {
  const lut = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) lut[value] = transform(value);
  const output = new Uint8ClampedArray(data.length);
  for (let offset = 0; offset < data.length; offset += 4) {
    output[offset] = lut[data[offset]];
    output[offset + 1] = lut[data[offset + 1]];
    output[offset + 2] = lut[data[offset + 2]];
    output[offset + 3] = data[offset + 3];
  }
  return output;
}

function adjustSaturation(data: Pixels, amount: number): Pixels {
  const factor = 1 + amount / 100;
  const output = new Uint8ClampedArray(data.length);
  for (let offset = 0; offset < data.length; offset += 4) {
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    output[offset] = luma + (r - luma) * factor;
    output[offset + 1] = luma + (g - luma) * factor;
    output[offset + 2] = luma + (b - luma) * factor;
    output[offset + 3] = data[offset + 3];
  }
  return output;
}

/** Separable box blur — cheap, and enough as the low-pass stage of an unsharp mask. */
export function boxBlur(data: Pixels, width: number, height: number, radius: number): Pixels {
  const safeRadius = Math.max(1, Math.round(radius));
  const horizontal = new Uint8ClampedArray(data.length);
  const output = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let samples = 0;
      for (let dx = -safeRadius; dx <= safeRadius; dx += 1) {
        const sx = Math.min(width - 1, Math.max(0, x + dx));
        const offset = (y * width + sx) * 4;
        r += data[offset];
        g += data[offset + 1];
        b += data[offset + 2];
        a += data[offset + 3];
        samples += 1;
      }
      const target = (y * width + x) * 4;
      horizontal[target] = r / samples;
      horizontal[target + 1] = g / samples;
      horizontal[target + 2] = b / samples;
      horizontal[target + 3] = a / samples;
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let samples = 0;
      for (let dy = -safeRadius; dy <= safeRadius; dy += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + dy));
        const offset = (sy * width + x) * 4;
        r += horizontal[offset];
        g += horizontal[offset + 1];
        b += horizontal[offset + 2];
        a += horizontal[offset + 3];
        samples += 1;
      }
      const target = (y * width + x) * 4;
      output[target] = r / samples;
      output[target + 1] = g / samples;
      output[target + 2] = b / samples;
      output[target + 3] = a / samples;
    }
  }
  return output;
}

function blend(a: Pixels, b: Pixels, weightB: number): Pixels {
  const output = new Uint8ClampedArray(a.length);
  for (let offset = 0; offset < a.length; offset += 4) {
    output[offset] = a[offset] * (1 - weightB) + b[offset] * weightB;
    output[offset + 1] = a[offset + 1] * (1 - weightB) + b[offset + 1] * weightB;
    output[offset + 2] = a[offset + 2] * (1 - weightB) + b[offset + 2] * weightB;
    output[offset + 3] = a[offset + 3];
  }
  return output;
}

function unsharpMask(data: Pixels, blurred: Pixels, amount: number): Pixels {
  const output = new Uint8ClampedArray(data.length);
  for (let offset = 0; offset < data.length; offset += 4) {
    output[offset] = data[offset] + (data[offset] - blurred[offset]) * amount;
    output[offset + 1] = data[offset + 1] + (data[offset + 1] - blurred[offset + 1]) * amount;
    output[offset + 2] = data[offset + 2] + (data[offset + 2] - blurred[offset + 2]) * amount;
    output[offset + 3] = data[offset + 3];
  }
  return output;
}
