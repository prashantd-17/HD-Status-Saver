/**
 * Product-wide constants that are not translated (brand, storage keys, layout ids).
 */
export const APP_BRAND = 'HD Status Saver';
export const APP_TAGLINE = 'Save. Create. Share.';
export const APP_VERSION = '1.0.0';
export const APP_PHASE = 'Phase 6';
export const APP_ANDROID_ID = 'app.hdstatussaver';

/**
 * Brand palette. Mirrors `brand/build/brand_config.py`, which generates every icon and
 * splash asset; keep the two in step when the identity changes.
 */
export const BRAND_COLORS = {
  forest: '#183B35',
  moss: '#416B55',
  sage: '#A9C7AD',
  ivory: '#F5F5F0',
  charcoal: '#141A17',
  night: '#0E1512',
} as const;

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
