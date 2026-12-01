import type { TranslationKey } from '../../i18n/translations/en';

/**
 * Native code → dictionary key.
 *
 * The plugin reports codes; the UI turns them into sentences. Keeping the table here
 * means a new native error cannot ship with untranslated copy by accident: the key must
 * exist in all eleven dictionaries or `npm run verify` fails.
 */
const ERROR_KEYS: Readonly<Record<string, TranslationKey>> = {
  NO_FOLDER_SELECTED: 'error.noFolder',
  FOLDER_PERMISSION_LOST: 'error.permissionLost',
  FOLDER_UNREADABLE: 'error.folderUnreadable',
  FOLDER_EMPTY: 'error.folderEmpty',
  PICKER_CANCELLED: 'error.cancelled',
  PICKER_UNAVAILABLE: 'error.pickerUnavailable',
  SCAN_FAILED: 'error.scanFailed',
  SOURCE_MISSING: 'error.sourceMissing',
  UNSUPPORTED_FORMAT: 'error.unsupportedFormat',
  READ_FAILED: 'error.folderUnreadable',
  WRITE_FAILED: 'error.writeFailed',
  INSUFFICIENT_STORAGE: 'error.insufficientStorage',
  NO_SHARE_TARGET: 'error.noShareTarget',
  PLAYER_UNAVAILABLE: 'error.playerUnavailable',
  WHATSAPP_NOT_INSTALLED: 'error.whatsappMissing',
  STORAGE_UNAVAILABLE: 'error.storageUnavailable',
  DATABASE_FAILED: 'error.generic',
  INVALID_ARGUMENT: 'error.generic',
  CANCELLED: 'error.cancelled',
};

/** Localised message for a native failure, or null when the code is unknown. */
export function errorKeyFor(code: string | null | undefined): TranslationKey | null {
  if (!code) return null;
  return ERROR_KEYS[code] ?? null;
}

export function knownNativeCodes(): readonly string[] {
  return Object.keys(ERROR_KEYS);
}
