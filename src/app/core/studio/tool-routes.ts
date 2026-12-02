/**
 * Which studio a tool opens.
 *
 * Kept in one map so the Create studio, the Tools directory and the tool detail page can
 * never disagree about whether a tool is real yet.
 */
const STUDIO_ROUTES: Record<string, string> = {
  crop: '/studio/photo',
  filters: '/studio/photo',
  enhance: '/studio/photo',
  compressimage: '/studio/compress',
  converter: '/studio/convert',
  collage: '/studio/collage',
  statusmaker: '/studio/status',
  quote: '/studio/quote',
  meme: '/studio/meme',
  trim: '/studio/video',
  compress: '/studio/video',
  // `merge` is deliberately absent: joining clips needs a multi-track timeline, which the
  // brief keeps out of Phase 3. The Tools directory still shows it as "coming soon".
};

export function studioRouteFor(toolId: string): string | null {
  return STUDIO_ROUTES[toolId] ?? null;
}

export function hasStudio(toolId: string): boolean {
  return toolId in STUDIO_ROUTES;
}
