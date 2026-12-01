import type { MediaItem } from '../models/media.model';

/**
 * Forgiving search for mock media: matches the subject tags, the localised media type,
 * and the localised date, so searching "video", "photo" or "beach" behaves sensibly in
 * every language without translating the sample files themselves.
 */
export function matchesQuery(item: MediaItem, query: string, typeLabel: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  const haystack = [item.kind, typeLabel.toLowerCase(), ...item.tags].join(' ');
  return needle
    .split(/\s+/)
    .filter(Boolean)
    .some((word) => haystack.includes(word));
}
