import type { TranslationKey } from '../../i18n/translations/en';
import type { IconName } from '../../shared/icons';

/**
 * Shared vocabulary for the Phase 4 smart tools.
 *
 * Every tool states *how* it works so the UI can label it honestly:
 * `rules` = local templates/heuristics, `classical` = deterministic image maths,
 * `ml` = an on-device model (only OCR, only on Android).
 */

export type SmartEngineKind = 'rules' | 'classical' | 'ml';

export const SMART_ENGINE_LABEL: Record<SmartEngineKind, TranslationKey> = {
  rules: 'smart.kind.rules',
  classical: 'smart.kind.classical',
  ml: 'smart.kind.ml',
};

export type SmartCategory = 'text' | 'image' | 'info' | 'assistant';

export const SMART_CATEGORY_LABEL: Record<SmartCategory, TranslationKey> = {
  text: 'smart.category.text',
  image: 'smart.category.image',
  info: 'smart.category.info',
  assistant: 'smart.category.assistant',
};

export const SMART_CATEGORY_BLURB: Record<SmartCategory, TranslationKey> = {
  text: 'smart.category.textBody',
  image: 'smart.category.imageBody',
  info: 'smart.category.infoBody',
  assistant: 'smart.category.assistantBody',
};

export interface SmartTool {
  readonly id: string;
  readonly route: string;
  readonly icon: IconName;
  readonly titleKey: TranslationKey;
  readonly descKey: TranslationKey;
  readonly category: SmartCategory;
  readonly engine: SmartEngineKind;
  /** Android-only tools say so in the list instead of pretending to work on the web. */
  readonly platforms: 'both' | 'android';
}

export const SMART_TOOLS: readonly SmartTool[] = [
  {
    id: 'ocr',
    route: '/smart/ocr',
    icon: 'text',
    titleKey: 'tool.ocr.name',
    descKey: 'smart.ocr.desc',
    category: 'text',
    engine: 'ml',
    platforms: 'android',
  },
  {
    id: 'caption',
    route: '/smart/captions',
    icon: 'quote',
    titleKey: 'tool.caption.name',
    descKey: 'smart.captions.desc',
    category: 'text',
    engine: 'rules',
    platforms: 'both',
  },
  {
    id: 'describe',
    route: '/smart/description',
    icon: 'library',
    titleKey: 'tool.describe.name',
    descKey: 'smart.describe.desc',
    category: 'text',
    engine: 'rules',
    platforms: 'both',
  },
  {
    id: 'hashtag',
    route: '/smart/hashtags',
    icon: 'hashtag',
    titleKey: 'tool.hashtag.name',
    descKey: 'smart.hashtags.desc',
    category: 'text',
    engine: 'rules',
    platforms: 'both',
  },
  {
    id: 'enhance',
    route: '/smart/enhance',
    icon: 'enhance',
    titleKey: 'smart.enhance.title',
    descKey: 'smart.enhance.desc',
    category: 'image',
    engine: 'classical',
    platforms: 'both',
  },
  {
    id: 'bgremove',
    route: '/smart/background',
    icon: 'background',
    titleKey: 'tool.bgremove.name',
    descKey: 'smart.background.desc',
    category: 'image',
    engine: 'classical',
    platforms: 'both',
  },
  {
    id: 'duplicates',
    route: '/smart/info',
    icon: 'info',
    titleKey: 'smart.info.title',
    descKey: 'smart.info.desc',
    category: 'info',
    engine: 'classical',
    platforms: 'both',
  },
  {
    id: 'assistant',
    route: '/smart/assistant',
    icon: 'sparkles',
    titleKey: 'smart.assistant.title',
    descKey: 'smart.assistant.desc',
    category: 'assistant',
    engine: 'rules',
    platforms: 'both',
  },
];

/* ── text generation vocabulary ─────────────────────────────────────────── */

export type CaptionCategory =
  | 'motivation'
  | 'love'
  | 'friendship'
  | 'attitude'
  | 'travel'
  | 'birthday'
  | 'celebration'
  | 'festival'
  | 'sad'
  | 'success'
  | 'life'
  | 'funny';

export const CAPTION_CATEGORIES: readonly CaptionCategory[] = [
  'motivation',
  'love',
  'friendship',
  'attitude',
  'travel',
  'birthday',
  'celebration',
  'festival',
  'sad',
  'success',
  'life',
  'funny',
];

export type CaptionTone =
  | 'simple'
  | 'emotional'
  | 'professional'
  | 'funny'
  | 'inspirational'
  | 'stylish';

export const CAPTION_TONES: readonly CaptionTone[] = [
  'simple',
  'emotional',
  'professional',
  'funny',
  'inspirational',
  'stylish',
];

export type CaptionLength = 'short' | 'medium' | 'long';

export const CAPTION_LENGTHS: readonly CaptionLength[] = ['short', 'medium', 'long'];

/** Locales that ship their own line bank; everything else falls back to English. */
export type TextLanguage = 'en' | 'hi' | 'mr';

export interface CaptionRequest {
  readonly category: CaptionCategory;
  readonly tone: CaptionTone;
  readonly length: CaptionLength;
  readonly topic: string;
  /** App language code (`en`, `hi`, `mr`, …). */
  readonly language: string;
  /** Changes the deterministic pick so "generate again" gives new lines. */
  readonly seed: number;
  readonly count?: number;
}

export interface CaptionSuggestion {
  readonly id: string;
  readonly text: string;
}

export interface CaptionResult {
  readonly suggestions: readonly CaptionSuggestion[];
  /** True when the requested locale has no bank and English content was used instead. */
  readonly fellBackToEnglish: boolean;
  readonly language: TextLanguage;
}

export interface HashtagRequest {
  readonly category: CaptionCategory;
  readonly topic: string;
  readonly language: string;
  readonly seed: number;
  readonly count?: number;
}

export interface HashtagResult {
  readonly tags: readonly string[];
  readonly fellBackToEnglish: boolean;
}

/* ── label maps (keys only; copy lives in the dictionaries) ─────────────── */

export const CATEGORY_LABEL_KEY: Record<CaptionCategory, TranslationKey> = {
  motivation: 'smart.category.motivation',
  love: 'smart.category.love',
  friendship: 'smart.category.friendship',
  attitude: 'smart.category.attitude',
  travel: 'smart.category.travel',
  birthday: 'smart.category.birthday',
  celebration: 'smart.category.celebration',
  festival: 'smart.category.festival',
  sad: 'smart.category.sad',
  success: 'smart.category.success',
  life: 'smart.category.life',
  funny: 'smart.category.funny',
};

export const TONE_LABEL_KEY: Record<CaptionTone, TranslationKey> = {
  simple: 'smart.tone.simple',
  emotional: 'smart.tone.emotional',
  professional: 'smart.tone.professional',
  funny: 'smart.tone.funny',
  inspirational: 'smart.tone.inspirational',
  stylish: 'smart.tone.stylish',
};

export const LENGTH_LABEL_KEY: Record<CaptionLength, TranslationKey> = {
  short: 'smart.length.short',
  medium: 'smart.length.medium',
  long: 'smart.length.long',
};
