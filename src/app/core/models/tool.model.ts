import type { TranslationKey } from '../../i18n/translations/en';
import type { IconName } from '../../shared/icons';

/** Studio grouping (Create screen). */
export type ToolCategory = 'photo' | 'video' | 'create' | 'smart';

/** Directory grouping (Tools screen). */
export type ToolSection = 'downloads' | 'video' | 'image' | 'ai' | 'privacy' | 'storage';

export type ToolStatus = 'ready' | 'soon';

export interface Tool {
  readonly id: string;
  readonly category: ToolCategory;
  readonly section: ToolSection;
  readonly icon: IconName;
  readonly nameKey: TranslationKey;
  readonly descKey: TranslationKey;
  /** Every catalogue entry resolves to a working route; `toolRouteFor` is the check. */
  readonly status: ToolStatus;
  /** Shown as a larger, featured card in the studio. */
  readonly featured?: boolean;
  /** Extra search terms (untranslated keywords) to make discovery forgiving. */
  readonly keywords?: readonly string[];
}

export const TOOL_CATEGORY_LABEL: Record<ToolCategory, TranslationKey> = {
  photo: 'studio.category.photo',
  video: 'studio.category.video',
  create: 'studio.category.create',
  smart: 'studio.category.smart',
};

export const TOOL_SECTION_LABEL: Record<ToolSection, TranslationKey> = {
  downloads: 'tools.categories.downloads',
  video: 'tools.categories.video',
  image: 'tools.categories.image',
  ai: 'tools.categories.ai',
  privacy: 'tools.categories.privacy',
  storage: 'tools.categories.storage',
};
