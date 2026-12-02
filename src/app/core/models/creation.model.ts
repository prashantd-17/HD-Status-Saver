import type { MediaKind } from './media.model';

/**
 * What a creation is, for the Library filters.
 *
 * Keep the list short and user-meaningful: the Library shows five categories, not one
 * per tool. A resized photo is still an edited photo; a trimmed clip is still an edited
 * video. The exact tool is recorded separately in `tool` for the report and history.
 */
export type CreationCategory =
  | 'edited-photo'
  | 'created-status'
  | 'collage'
  | 'quote-meme'
  | 'edited-video';

export const CREATION_CATEGORIES: readonly CreationCategory[] = [
  'edited-photo',
  'created-status',
  'collage',
  'quote-meme',
  'edited-video',
];

/** One finished file, either written to the device gallery or kept in the web sandbox. */
export interface CreationRecord {
  readonly id: string;
  readonly category: CreationCategory;
  readonly kind: MediaKind;
  /** Which studio produced it, e.g. `photo-editor`, `collage-maker`. */
  readonly tool: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  /** Video length in milliseconds; absent for images. */
  readonly durationMs?: number;
  readonly createdAt: string;
  /** Content URI of the saved gallery copy (native only). */
  readonly savedUri?: string;
  /** Object/data URL for the current session (web), or a streamed preview URI (native). */
  readonly previewUrl?: string;
}

export interface ExportRequest {
  readonly category: CreationCategory;
  readonly tool: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly kind: MediaKind;
  readonly width: number;
  readonly height: number;
  readonly durationMs?: number;
  readonly blob: Blob;
}

export interface ExportResult {
  readonly record: CreationRecord;
  /** True when the file exists only in this browser session (demo engine). */
  readonly simulated: boolean;
}

export type ExportStage = 'preparing' | 'encoding' | 'writing' | 'registering' | 'done';

export interface ExportProgress {
  readonly active: boolean;
  readonly percent: number;
  readonly stage: ExportStage;
}

export const IDLE_EXPORT: ExportProgress = { active: false, percent: 0, stage: 'done' };

/** Human label key for a category; used by Library chips and creation toasts. */
export const CREATION_LABEL_KEYS = {
  'edited-photo': 'creation.category.editedPhoto',
  'created-status': 'creation.category.status',
  collage: 'creation.category.collage',
  'quote-meme': 'creation.category.quote',
  'edited-video': 'creation.category.video',
} as const;

export function extensionFor(mimeType: string): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'video/mp4':
      return 'mp4';
    case 'video/webm':
      return 'webm';
    default:
      return 'bin';
  }
}

export function creationFileName(prefix: string, mimeType: string, at: Date = new Date()): string {
  const stamp = [
    at.getFullYear(),
    `${at.getMonth() + 1}`.padStart(2, '0'),
    `${at.getDate()}`.padStart(2, '0'),
    '-',
    `${at.getHours()}`.padStart(2, '0'),
    `${at.getMinutes()}`.padStart(2, '0'),
    `${at.getSeconds()}`.padStart(2, '0'),
  ].join('');
  return `HDS-${prefix}-${stamp}.${extensionFor(mimeType)}`;
}
