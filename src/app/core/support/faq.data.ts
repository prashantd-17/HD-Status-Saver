import type { TranslationKey } from '../../i18n/translations/en';

export interface FaqEntry {
  readonly id: string;
  readonly questionKey: TranslationKey;
  readonly answerKey: TranslationKey;
}

/**
 * Help centre content, written locally.
 *
 * The answers describe what this build actually does — including the parts that depend on
 * the device (vendor pickers, WhatsApp not installed, Android version) — rather than
 * promising a uniform experience.
 */
export const FAQ_ENTRIES: readonly FaqEntry[] = [
  { id: 'folder', questionKey: 'help.q.folder', answerKey: 'help.a.folder' },
  { id: 'missing', questionKey: 'help.q.missing', answerKey: 'help.a.missing' },
  { id: 'unavailable', questionKey: 'help.q.unavailable', answerKey: 'help.a.unavailable' },
  { id: 'saveImage', questionKey: 'help.q.saveImage', answerKey: 'help.a.saveImage' },
  { id: 'saveVideo', questionKey: 'help.q.saveVideo', answerKey: 'help.a.saveVideo' },
  { id: 'share', questionKey: 'help.q.share', answerKey: 'help.a.share' },
  { id: 'studio', questionKey: 'help.q.studio', answerKey: 'help.a.studio' },
  { id: 'videoExport', questionKey: 'help.q.videoExport', answerKey: 'help.a.videoExport' },
  { id: 'where', questionKey: 'help.q.where', answerKey: 'help.a.where' },
  { id: 'storage', questionKey: 'help.q.storage', answerKey: 'help.a.storage' },
  { id: 'devices', questionKey: 'help.q.devices', answerKey: 'help.a.devices' },
  { id: 'offline', questionKey: 'help.q.offline', answerKey: 'help.a.offline' },
  { id: 'permissions', questionKey: 'help.q.permissions', answerKey: 'help.a.permissions' },
  { id: 'restore', questionKey: 'help.q.restore', answerKey: 'help.a.restore' },
];
