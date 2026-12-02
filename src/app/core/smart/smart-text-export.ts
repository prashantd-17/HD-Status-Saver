/**
 * Saving plain text.
 *
 * Text is not media, so it never goes into the Library database: on the web it becomes a
 * download, and on Android it goes through the system share sheet (which can save to Drive or
 * Files) with a plain download as the fallback. Nothing is written silently.
 */
export type TextExportResult = 'shared' | 'downloaded' | 'unavailable';

export async function exportTextFile(fileName: string, text: string): Promise<TextExportResult> {
  const file = new File([text], fileName, { type: 'text/plain' });
  const nav = globalThis.navigator as Navigator & {
    canShare?: (data: { files?: File[] }) => boolean;
    share?: (data: { files?: File[]; title?: string; text?: string }) => Promise<void>;
  };

  if (typeof nav?.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: fileName });
      return 'shared';
    } catch (error) {
      // A cancelled share is not a failure worth a dialog; fall through to the download.
      if (error instanceof DOMException && error.name === 'AbortError') return 'unavailable';
    }
  }

  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
  }

  return 'unavailable';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand?.('copy') ?? false;
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

/** Keeps the last few saved texts locally — small, non-media, and never in SQLite. */
const TEXT_STORE = 'hds.smart.texts';

export interface SavedText {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly savedAt: number;
}

export function loadSavedTexts(): readonly SavedText[] {
  try {
    const raw = localStorage.getItem(TEXT_STORE);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is SavedText =>
      typeof entry === 'object' && entry !== null && 'body' in entry && typeof (entry as SavedText).body === 'string',
    );
  } catch {
    return [];
  }
}

export function saveText(title: string, body: string): boolean {
  const entry: SavedText = {
    id: `text-${Date.now().toString(36)}`,
    title: title.slice(0, 80),
    body,
    savedAt: Date.now(),
  };
  const next = [entry, ...loadSavedTexts()].slice(0, 40);
  try {
    localStorage.setItem(TEXT_STORE, JSON.stringify(next));
    return true;
  } catch {
    // Storage can be full or blocked (private mode); the caller reports the truth.
    return false;
  }
}
