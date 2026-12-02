import type { MediaItem } from '../models/media.model';

/**
 * Local media search.
 *
 * Everything here is deterministic and explainable: it scores real fields of real files
 * (name, type, date, size, tags, collection, and any OCR text the user has run on the item).
 * There is no model, no embedding, no network, and nothing is invented — a hit is always a
 * file that actually matched, and the UI can say *why* it matched.
 *
 * Kept free of Angular imports so it can be unit-tested directly (scripts/tests/search.test.ts).
 */

export type SearchKind = 'all' | 'image' | 'video';
export type SearchSource = 'all' | 'library' | 'statuses';
export type SearchSort = 'relevance' | 'newest' | 'largest' | 'name';

/** Which part of the item matched. The UI shows these as small reasons on each result. */
export type MatchField = 'name' | 'ocr' | 'tags' | 'collection' | 'type' | 'date' | 'size';

export interface SearchContext {
  readonly favourites: ReadonlySet<string>;
  readonly collectionNames: ReadonlyMap<string, string>;
  /** OCR text the user has already extracted for an item, keyed by item id. */
  readonly ocrText: ReadonlyMap<string, string>;
  /** Injected so date filters and sorting are testable. */
  readonly nowMs: number;
}

export interface SearchFilters {
  readonly text: string;
  readonly kind: SearchKind;
  readonly source: SearchSource;
  readonly favouritesOnly: boolean;
  readonly collectionId: string | null;
  /** Restrict to items that appeared within this many days. */
  readonly sinceDays: number | null;
  readonly minBytes: number;
  readonly sort: SearchSort;
}

export interface SearchHit {
  readonly item: MediaItem;
  readonly score: number;
  readonly matched: readonly MatchField[];
}

export const DEFAULT_FILTERS: SearchFilters = {
  text: '',
  kind: 'all',
  source: 'all',
  favouritesOnly: false,
  collectionId: null,
  sinceDays: null,
  minBytes: 0,
  sort: 'relevance',
};

/** Field weights: a filename hit outranks a tag hit, which outranks a type hit. */
const WEIGHTS: Record<MatchField, number> = {
  name: 10,
  ocr: 8,
  tags: 6,
  collection: 4,
  type: 3,
  date: 2,
  size: 1,
};

const DAY_MS = 86_400_000;

/** Lowercased word tokens. Letters + combining marks + digits keep Devanagari, Tamil,
 * Bengali, Urdu … intact — Indic vowel signs and Arabic vowel marks are \p{M}, not \p{L}. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{L}\p{M}\p{N}]+/gu)?.filter((t) => t.length > 0) ?? [];
}

/** The searchable name of an item: the real filename when there is one. */
export function displayName(item: MediaItem): string {
  if (item.fileName) return item.fileName;
  const tail = item.src.split('/').pop();
  return tail && tail.length > 0 ? tail : item.id;
}

function withinDays(iso: string, days: number, nowMs: number): boolean {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return false;
  return nowMs - at <= days * DAY_MS;
}

function sizeBucket(item: MediaItem): string {
  const mb = item.sizeBytes / (1024 * 1024);
  if (mb < 1) return 'kb small tiny';
  if (mb < 5) return 'mb medium';
  if (mb < 25) return 'mb large';
  return 'large big huge';
}

function passesFilters(item: MediaItem, filters: SearchFilters, ctx: SearchContext): boolean {
  if (filters.kind !== 'all' && item.kind !== filters.kind) return false;
  if (filters.source === 'statuses' && item.origin !== 'status' && item.source !== 'status') return false;
  if (filters.source === 'library' && (item.origin === 'status' || item.source === 'status')) return false;
  if (filters.favouritesOnly && !ctx.favourites.has(item.id)) return false;
  if (filters.collectionId && !item.collectionIds.includes(filters.collectionId)) return false;
  if (filters.sinceDays !== null && !withinDays(item.availableAt, filters.sinceDays, ctx.nowMs)) return false;
  if (filters.minBytes > 0 && item.sizeBytes < filters.minBytes) return false;
  return true;
}

/**
 * Score one item against the query tokens.
 * A token must appear somewhere (an AND over tokens) — otherwise every result would show up.
 */
export function scoreItem(
  item: MediaItem,
  tokens: readonly string[],
  ctx: SearchContext,
): { score: number; matched: MatchField[] } {
  const name = displayName(item).toLowerCase();
  const tags = item.tags.join(' ').toLowerCase();
  const collections = item.collectionIds
    .map((id) => ctx.collectionNames.get(id) ?? '')
    .join(' ')
    .toLowerCase();
  const ocr = (ctx.ocrText.get(item.id) ?? '').toLowerCase();
  const typeWords = `${item.kind} ${item.mimeType ?? ''} ${item.sourceApplication ?? ''}`.toLowerCase();
  const dateWords = item.availableAt.slice(0, 10);
  const sizeWords = sizeBucket(item);

  const matched = new Set<MatchField>();
  let score = 0;

  for (const token of tokens) {
    let hit = false;
    if (name.includes(token)) {
      score += WEIGHTS.name;
      matched.add('name');
      hit = true;
    }
    if (ocr.includes(token)) {
      score += WEIGHTS.ocr;
      matched.add('ocr');
      hit = true;
    }
    if (tags.includes(token)) {
      score += WEIGHTS.tags;
      matched.add('tags');
      hit = true;
    }
    if (collections.includes(token)) {
      score += WEIGHTS.collection;
      matched.add('collection');
      hit = true;
    }
    if (typeWords.includes(token)) {
      score += WEIGHTS.type;
      matched.add('type');
      hit = true;
    }
    if (dateWords.includes(token) || (token === 'today' && withinDays(item.availableAt, 1, ctx.nowMs))) {
      score += WEIGHTS.date;
      matched.add('date');
      hit = true;
    }
    if (sizeWords.includes(token)) {
      score += WEIGHTS.size;
      matched.add('size');
      hit = true;
    }
    if (!hit) return { score: 0, matched: [] };
  }

  // A name that starts with the query is a stronger signal than an incidental substring.
  if (tokens.length > 0 && tokens.every((t) => name.startsWith(t))) score += 5;

  return { score, matched: [...matched] };
}

/** Run the whole query: filter → score → sort. Returns real items only. */
export function runSearch(
  items: readonly MediaItem[],
  filters: SearchFilters,
  ctx: SearchContext,
): SearchHit[] {
  const tokens = tokenize(filters.text);
  const hits: SearchHit[] = [];
  for (const item of items) {
    if (!passesFilters(item, filters, ctx)) continue;
    const { score, matched } = scoreItem(item, tokens, ctx);
    if (tokens.length > 0 && matched.length === 0) continue;
    hits.push({ item, score, matched });
  }

  const byNewest = (a: SearchHit, b: SearchHit) =>
    Date.parse(b.item.availableAt) - Date.parse(a.item.availableAt);

  switch (filters.sort) {
    case 'newest':
      hits.sort(byNewest);
      break;
    case 'largest':
      hits.sort((a, b) => b.item.sizeBytes - a.item.sizeBytes);
      break;
    case 'name':
      hits.sort((a, b) => displayName(a.item).localeCompare(displayName(b.item)));
      break;
    case 'relevance':
    default:
      hits.sort((a, b) => b.score - a.score || byNewest(a, b));
      break;
  }
  return hits;
}

/** True when any filter differs from the defaults (used to enable "clear filters"). */
export function hasActiveFilters(filters: SearchFilters): boolean {
  return (
    filters.kind !== 'all' ||
    filters.source !== 'all' ||
    filters.favouritesOnly ||
    filters.collectionId !== null ||
    filters.sinceDays !== null ||
    filters.minBytes > 0
  );
}
