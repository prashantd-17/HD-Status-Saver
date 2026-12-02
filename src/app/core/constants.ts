/**
 * Product-wide constants that are not translated (brand, storage keys, layout ids).
 */
export const APP_BRAND = 'HD Status Saver';
export const APP_TAGLINE = 'Save. Create. Share.';
/**
 * The single source of truth for the shipped version. Anything user-visible that names a
 * version (About, Settings, share-sheet text) reads this — never a literal.
 *
 * A second constant used to print a build-stage number next to it, while the copy elsewhere
 * still said "Phase 1"/"Phase 2". A shipped product does not advertise its build stages, so
 * the concept is gone and this is the only place a version exists.
 */
export const APP_VERSION = '1.0.0';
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
  /** Text the user extracted with OCR, keyed by media id — searched by Smart Search. */
  ocrText: 'hds.ocr-text',
  recentViews: 'hds.recent-views',
  onboarding: 'hds.onboarding',
  navCollapsed: 'hds.nav-collapsed',
} as const;
