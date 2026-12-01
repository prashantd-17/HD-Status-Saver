import type { MediaItem } from '../models/media.model';

/**
 * Forgiving search: matches subject tags, the localised media type and the file name.
 * Comparisons are case-insensitive because status file names are usually upper case
 * (`IMG-20240101-WA0001.jpg`) while people type lower case.
 */
export function matchesQuery(item: MediaItem, query: string, typeLabel: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  const haystack = [item.kind, typeLabel, item.fileName ?? '', ...item.tags]
    .join(' ')
    .toLowerCase();
  return needle
    .split(/\s+/)
    .filter(Boolean)
    .some((word) => haystack.includes(word));
}
