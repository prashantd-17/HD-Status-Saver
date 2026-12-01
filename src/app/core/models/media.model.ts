import type { TranslationKey } from '../../i18n/translations/en';

export type MediaKind = 'image' | 'video';

/** Where a library item originally came from. */
export type MediaSource = 'status' | 'download' | 'editor';

export interface MediaItem {
  readonly id: string;
  readonly kind: MediaKind;
  /** Path under /assets — mock media in Phase 1, real files later. */
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  /** Video length in seconds. */
  readonly durationSec?: number;
  /** ISO timestamp of when the item appeared (status age). */
  readonly availableAt: string;
  readonly source: MediaSource;
  readonly collectionIds: readonly string[];
  /** Untranslated subject keywords so search feels real without translating samples. */
  readonly tags: readonly string[];
  /** Demo hook: one item always fails so the error path can be reviewed. */
  readonly simulatedSaveError?: boolean;
}

export interface Collection {
  readonly id: string;
  /** Translation key for one of the built-in collections. */
  readonly nameKey?: TranslationKey;
  /** User-created collections store the typed name directly. */
  readonly name?: string;
  readonly coverSrc: string;
}

export interface CollectionWithCount extends Collection {
  readonly count: number;
}

export function isVideo(item: MediaItem): boolean {
  return item.kind === 'video';
}
