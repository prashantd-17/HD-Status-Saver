/**
 * Product-wide constants that are not translated (brand, storage keys, layout ids).
 */
export const APP_BRAND = 'HD Status Saver';
/** Monogram used until the final logo exists (Phase 1 brand placeholder). */
export const APP_BRAND_SHORT = 'HD';
export const APP_TAGLINE = 'Save. Create. Share.';
export const APP_VERSION = '1.0.0';
export const APP_PHASE = 'Phase 5';

/** localStorage namespaces — prefixed so they never collide on the web. */
export const STORAGE_KEYS = {
  language: 'hds.lang',
  theme: 'hds.theme',
  textScale: 'hds.text-scale',
  favourites: 'hds.favourites',
  saved: 'hds.saved',
  preferences: 'hds.preferences',
  collections: 'hds.collections',
  collectionsV2: 'hds.collections.v2',
  searchHistory: 'hds.search-history',
  recentViews: 'hds.recent-views',
  onboarding: 'hds.onboarding',
  navCollapsed: 'hds.nav-collapsed',
} as const;
