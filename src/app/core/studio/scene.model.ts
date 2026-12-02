import type { TranslationKey } from '../../i18n/translations/en';

/**
 * The scene is the shared canvas document behind the Status Creator, the Quote card and
 * the Meme maker. It is plain JSON: serialising it gives undo/redo, templates and future
 * project files for free, and the renderer is the only place that knows about pixels.
 */

export type SceneAspectId = '9:16' | '1:1' | '4:5' | '16:9';

export interface SceneSize {
  readonly id: SceneAspectId;
  readonly width: number;
  readonly height: number;
}

export const SCENE_SIZES: readonly SceneSize[] = [
  { id: '9:16', width: 1080, height: 1920 },
  { id: '4:5', width: 1080, height: 1350 },
  { id: '1:1', width: 1080, height: 1080 },
  { id: '16:9', width: 1920, height: 1080 },
];

export type PatternId = 'dots' | 'grid' | 'waves' | 'rays' | 'none';

export type SceneBackground =
  | { readonly kind: 'solid'; readonly color: string }
  | { readonly kind: 'gradient'; readonly from: string; readonly to: string; readonly angle: number }
  | { readonly kind: 'pattern'; readonly pattern: PatternId; readonly color: string; readonly accent: string }
  | { readonly kind: 'image'; readonly assetId: string; readonly source: string; readonly fit: 'cover' | 'contain' };

export interface SceneElementBase {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly opacity: number;
  readonly locked?: boolean;
}

export type TextAlign = 'start' | 'center' | 'end';

export interface SceneText extends SceneElementBase {
  readonly type: 'text';
  readonly text: string;
  readonly fontFamily: 'sans' | 'serif' | 'display' | 'mono';
  readonly fontSize: number;
  readonly fontWeight: 400 | 500 | 600 | 700 | 800;
  readonly color: string;
  readonly align: TextAlign;
  readonly lineHeight: number;
  readonly letterSpacing: number;
  readonly shadow: boolean;
  readonly stroke: boolean;
  readonly strokeColor: string;
  readonly background: string | null;
  readonly padding: number;
  readonly radius: number;
  readonly uppercase: boolean;
}

export interface SceneImage extends SceneElementBase {
  readonly type: 'image';
  readonly assetId: string;
  readonly source: string;
  readonly fit: 'cover' | 'contain';
  readonly radius: number;
}

export interface SceneShape extends SceneElementBase {
  readonly type: 'shape';
  readonly shape: 'rect' | 'circle' | 'line' | 'ring';
  readonly fill: string;
  readonly strokeColor: string;
  readonly strokeWidth: number;
}

export interface SceneSticker extends SceneElementBase {
  readonly type: 'sticker';
  readonly glyph: string;
  readonly color: string;
}

export type SceneElement = SceneText | SceneImage | SceneShape | SceneSticker;

export interface Scene {
  readonly width: number;
  readonly height: number;
  readonly background: SceneBackground;
  /** Draw order: index 0 is furthest back. */
  readonly elements: readonly SceneElement[];
}

export interface SceneAsset {
  readonly id: string;
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_PADDING = 48;
export const FONT_STACKS = {
  sans: "'Noto Sans', system-ui, sans-serif",
  serif: "Georgia, 'Noto Serif', serif",
  display: "'Noto Sans', 'Segoe UI', system-ui, sans-serif",
  mono: "'Noto Sans Mono', ui-monospace, monospace",
} as const;

export const FONT_SIZE_STEPS: readonly number[] = [32, 40, 48, 56, 64, 80, 96, 120, 144];

export const STICKERS: readonly string[] = [
  '✨', '🎉', '🎂', '❤️', '🌼', '🌞', '🌈', '⭐️', '🔥', '🍀',
  '🎈', '🎊', '🥳', '📸', '✈️', '🏖️', '🌙', '☕️', '🎵', '👑',
];

export const TEXT_ALIGNMENTS: readonly { id: TextAlign; labelKey: TranslationKey }[] = [
  { id: 'start', labelKey: 'studio.align.start' },
  { id: 'center', labelKey: 'studio.align.center' },
  { id: 'end', labelKey: 'studio.align.end' },
];

export const SHAPE_PRESETS = [
  { id: 'rect', labelKey: 'studio.shape.rect' },
  { id: 'circle', labelKey: 'studio.shape.circle' },
  { id: 'line', labelKey: 'studio.shape.line' },
  { id: 'ring', labelKey: 'studio.shape.ring' },
] as const;

export const COLOR_SWATCHES: readonly string[] = [
  '#ffffff', '#f5f5f0', '#ffd9a0', '#ff8a65', '#e57373', '#ba68c8',
  '#7986cb', '#4fc3f7', '#4db6ac', '#81c784', '#a9c7ad', '#183b35',
  '#111111', '#3b4842', '#ffd54f', '#f06292',
];

export const GRADIENT_PRESETS: readonly { from: string; to: string; angle: number }[] = [
  { from: '#183b35', to: '#416b55', angle: 160 },
  { from: '#ffd9a0', to: '#ff8a65', angle: 135 },
  { from: '#4fc3f7', to: '#183b35', angle: 200 },
  { from: '#f8bbd0', to: '#ba68c8', angle: 120 },
  { from: '#0e1512', to: '#24332c', angle: 180 },
  { from: '#fff3e0', to: '#ffd54f', angle: 150 },
];

export const PATTERN_IDS: readonly PatternId[] = ['none', 'dots', 'grid', 'waves', 'rays'];

let sequence = 0;

/** Deterministic ids keep templates diffable and avoid `Math.random` in tests. */
export function nextSceneId(prefix = 'el'): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

export function resetSceneIds(): void {
  sequence = 0;
}

export function solidBackground(color = '#183b35'): SceneBackground {
  return { kind: 'solid', color };
}

export function gradientBackground(
  from = '#183b35',
  to = '#416b55',
  angle = 160,
): SceneBackground {
  return { kind: 'gradient', from, to, angle };
}

export function imageBackground(asset: SceneAsset): SceneBackground {
  return { kind: 'image', assetId: asset.id, source: asset.url, fit: 'cover' };
}

export function emptyScene(width = 1080, height = 1920): Scene {
  return { width, height, background: solidBackground(), elements: [] };
}

export function createTextElement(
  text: string,
  scene: Pick<Scene, 'width' | 'height'>,
  overrides: Partial<Omit<SceneText, 'type' | 'id'>> = {},
): SceneText {
  const width = Math.round(scene.width * 0.8);
  const height = 220;
  return {
    id: nextSceneId('text'),
    type: 'text',
    x: Math.round((scene.width - width) / 2),
    y: Math.round(scene.height * 0.4),
    width,
    height,
    rotation: 0,
    opacity: 1,
    text,
    fontFamily: 'sans',
    fontSize: 88,
    fontWeight: 700,
    color: '#ffffff',
    align: 'center',
    lineHeight: 1.25,
    letterSpacing: 0,
    shadow: false,
    stroke: false,
    strokeColor: '#111111',
    background: null,
    padding: 12,
    radius: 16,
    uppercase: false,
    ...overrides,
  };
}

export function createImageElement(
  asset: SceneAsset,
  scene: Pick<Scene, 'width' | 'height'>,
  overrides: Partial<Omit<SceneImage, 'type' | 'id'>> = {},
): SceneImage {
  const width = Math.round(scene.width * 0.6);
  return {
    id: nextSceneId('image'),
    type: 'image',
    x: Math.round((scene.width - width) / 2),
    y: Math.round(scene.height * 0.3),
    width,
    height: Math.round(width * 0.75),
    rotation: 0,
    opacity: 1,
    assetId: asset.id,
    source: asset.url,
    fit: 'cover',
    radius: 24,
    ...overrides,
  };
}

export function createShapeElement(
  shape: SceneShape['shape'] = 'rect',
  scene: Pick<Scene, 'width' | 'height'>,
  overrides: Partial<Omit<SceneShape, 'type' | 'id'>> = {},
): SceneShape {
  const width = Math.round(scene.width * 0.5);
  return {
    id: nextSceneId('shape'),
    type: 'shape',
    shape,
    x: Math.round((scene.width - width) / 2),
    y: Math.round(scene.height * 0.2),
    width,
    height: Math.round(width * 0.5),
    rotation: 0,
    opacity: 1,
    fill: '#a9c7ad',
    strokeColor: '#ffffff',
    strokeWidth: 0,
    ...overrides,
  };
}

export function createStickerElement(
  glyph: string,
  scene: Pick<Scene, 'width' | 'height'>,
  overrides: Partial<Omit<SceneSticker, 'type' | 'id'>> = {},
): SceneSticker {
  const size = Math.round(scene.width * 0.22);
  return {
    id: nextSceneId('sticker'),
    type: 'sticker',
    glyph,
    x: Math.round((scene.width - size) / 2),
    y: Math.round(scene.height * 0.15),
    width: size,
    height: size,
    rotation: 0,
    opacity: 1,
    color: '#ffffff',
    ...overrides,
  };
}

export function replaceElement(scene: Scene, element: SceneElement): Scene {
  return {
    ...scene,
    elements: scene.elements.map((entry) => (entry.id === element.id ? element : entry)),
  };
}

export function addElement(scene: Scene, element: SceneElement): Scene {
  return { ...scene, elements: [...scene.elements, element] };
}

export function removeElement(scene: Scene, id: string): Scene {
  return { ...scene, elements: scene.elements.filter((entry) => entry.id !== id) };
}

export function duplicateElement(scene: Scene, id: string): Scene {
  const source = scene.elements.find((entry) => entry.id === id);
  if (!source) return scene;
  const copy: SceneElement = {
    ...source,
    id: nextSceneId(source.type),
    x: Math.min(scene.width - 24, source.x + 36),
    y: Math.min(scene.height - 24, source.y + 36),
  };
  return { ...scene, elements: [...scene.elements, copy] };
}

export type LayerMove = 'forward' | 'backward' | 'front' | 'back';

export function moveLayer(scene: Scene, id: string, move: LayerMove): Scene {
  const index = scene.elements.findIndex((entry) => entry.id === id);
  if (index < 0) return scene;
  const elements = [...scene.elements];
  const [element] = elements.splice(index, 1);
  switch (move) {
    case 'forward':
      elements.splice(Math.min(elements.length, index + 1), 0, element);
      break;
    case 'backward':
      elements.splice(Math.max(0, index - 1), 0, element);
      break;
    case 'front':
      elements.push(element);
      break;
    case 'back':
      elements.unshift(element);
      break;
  }
  return { ...scene, elements };
}

/** Keeps at least a quarter of an element on the canvas so it can always be grabbed. */
export function clampElement(
  element: SceneElement,
  scene: Pick<Scene, 'width' | 'height'>,
): SceneElement {
  const minVisible = 24;
  const x = Math.min(Math.max(element.x, -element.width + minVisible), scene.width - minVisible);
  const y = Math.min(Math.max(element.y, -element.height + minVisible), scene.height - minVisible);
  return { ...element, x, y };
}

export interface SceneTemplate {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly size: SceneAspectId;
  readonly build: (scene: Pick<Scene, 'width' | 'height'>) => Scene;
}

/** Templates are ours and fully editable; the copy comes from the dictionaries. */
export const TEMPLATE_ORDER: readonly { id: string; labelKey: TranslationKey }[] = [
  { id: 'birthday', labelKey: 'template.birthday.title' },
  { id: 'festival', labelKey: 'template.festival.title' },
  { id: 'congrats', labelKey: 'template.congrats.title' },
  { id: 'motivation', labelKey: 'template.motivation.title' },
  { id: 'love', labelKey: 'template.love.title' },
  { id: 'travel', labelKey: 'template.travel.title' },
  { id: 'celebration', labelKey: 'template.celebration.title' },
  { id: 'announcement', labelKey: 'template.announcement.title' },
];

/**
 * Builds an editable template scene. Colours and layout are ours; the copy comes from the
 * dictionaries, so a Hindi user gets a Hindi template rather than an English screenshot.
 */
export function buildTemplate(
  id: string,
  size: Pick<Scene, 'width' | 'height'>,
  copy: { title: string; subtitle: string },
  palette: { from: string; to: string; accent: string; text: string } = {
    from: '#183b35',
    to: '#416b55',
    accent: '#a9c7ad',
    text: '#ffffff',
  },
): Scene {
  const width = size.width;
  const height = size.height;
  const titleTop = Math.round(height * 0.34);
  const title = createTextElement(copy.title, size, {
    text: copy.title,
    x: Math.round(width * 0.1),
    y: titleTop,
    width: Math.round(width * 0.8),
    height: Math.round(height * 0.24),
    fontSize: Math.round(width * 0.105),
    fontWeight: 800,
    color: palette.text,
    lineHeight: 1.15,
    shadow: true,
  });
  const subtitle = createTextElement(copy.subtitle, size, {
    text: copy.subtitle,
    x: Math.round(width * 0.1),
    y: titleTop + Math.round(height * 0.24),
    width: Math.round(width * 0.8),
    height: Math.round(height * 0.16),
    fontSize: Math.round(width * 0.045),
    fontWeight: 500,
    color: palette.accent,
    lineHeight: 1.4,
  });
  const accent = createShapeElement('line', size, {
    x: Math.round(width * 0.1),
    y: titleTop - Math.round(height * 0.05),
    width: Math.round(width * 0.16),
    height: 8,
    fill: palette.accent,
  });

  return {
    width,
    height,
    background: gradientBackground(palette.from, palette.to, 150),
    elements: [accent, title, subtitle],
  };
}

export function sceneAspectSize(id: SceneAspectId): SceneSize {
  return SCENE_SIZES.find((size) => size.id === id) ?? SCENE_SIZES[0];
}
