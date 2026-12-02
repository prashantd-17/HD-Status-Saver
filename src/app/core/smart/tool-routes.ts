import { studioRouteFor } from '../studio/tool-routes';

/**
 * Tool id → Smart Tools route.
 *
 * `enhance` moves here in Phase 4: the photo editor still has its manual Enhance tab, but the
 * dedicated tool is the auto-measured one. Everything else keeps its Phase 3 studio route.
 */
const SMART_ROUTES: Record<string, string> = {
  ocr: '/smart/ocr',
  caption: '/smart/captions',
  describe: '/smart/description',
  hashtag: '/smart/hashtags',
  bgremove: '/smart/background',
  duplicates: '/smart/info',
  enhance: '/smart/enhance',
  search: '/smart/search',
  downloader: '/smart/import',
  vault: '/smart/vault',
  storage: '/settings/storage',
};

export function smartRouteFor(toolId: string): string | null {
  return SMART_ROUTES[toolId] ?? null;
}

/** The one question both the studio and the Tools directory ask. */
export function toolRouteFor(toolId: string): string | null {
  return smartRouteFor(toolId) ?? studioRouteFor(toolId);
}

export function isToolReady(toolId: string): boolean {
  return toolRouteFor(toolId) !== null;
}
