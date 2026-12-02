import type { TranslationKey } from '../../i18n/translations/en';
import type { CreationCategory } from './creation.model';

export type MediaKind = 'image' | 'video';

/** Where a library item originally came from. */
export type MediaSource = 'status' | 'download' | 'editor';

/** Which app a status file came from; `import` means the user picked it by hand. */
export type SourceApplication = 'whatsapp' | 'business' | 'import' | 'unknown';

/** The kind of folder the user authorised. */
export type FolderType = 'whatsapp' | 'business' | 'unknown';

/** How a media item entered the app. */
export type MediaOrigin = 'status' | 'import' | 'download' | 'creation';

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

  /* ── Phase 2: real media ──────────────────────────────────────────────
   * Optional so the demo catalogue and created media stay valid without them.
   */

  /** Full-resolution media URL (content URI streamed by Capacitor on Android). */
  readonly previewSrc?: string;
  /** Cached thumbnail URL when one has been generated. */
  readonly thumbnailSrc?: string;
  readonly fileName?: string;
  readonly mimeType?: string;
  /** Content URI of the original file — never a filesystem path. */
  readonly sourceUri?: string;
  /** Content URI of the saved gallery copy. */
  readonly savedUri?: string;
  /** Id the native engine assigned to this media. */
  readonly nativeId?: string;
  /** Row id in the local downloads database. */
  readonly downloadRecordId?: string;
  readonly isDownloaded?: boolean;
  readonly origin?: MediaOrigin;
  readonly sourceApplication?: SourceApplication;

  /* ── Phase 3: studio creations ──────────────────────────────────────── */

  /** Set when the Library item was produced by an editor or generator. */
  readonly creationCategory?: CreationCategory;
  /** Which studio produced it (`photo-editor`, `collage-maker`, …). */
  readonly tool?: string;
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
