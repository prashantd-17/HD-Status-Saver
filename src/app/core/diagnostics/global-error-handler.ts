import { ErrorHandler, Injectable, isDevMode } from '@angular/core';

/**
 * Last-resort error handling for the web layer.
 *
 * A failure inside a component must never leave the user on a dead button: the error is
 * recorded locally (bounded ring buffer in `localStorage`, no network, nothing leaves the
 * device) and swallowed, so the rest of the app keeps working. In development the stack is
 * also printed to the console. The record is what the release documentation refers to when
 * it says crash reports are on-device only.
 */
export const DIAGNOSTICS_KEY = 'hds.diagnostics.last-errors';
const MAX_ENTRIES = 10;

export interface DiagnosticsEntry {
  readonly at: string;
  readonly message: string;
  readonly stack?: string;
}

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  handleError(error: unknown): void {
    const entry = toEntry(error);

    if (isDevMode()) {
      console.error('[hds] unhandled error', error);
    }

    try {
      const raw = localStorage.getItem(DIAGNOSTICS_KEY);
      const previous: DiagnosticsEntry[] = raw ? (JSON.parse(raw) as DiagnosticsEntry[]) : [];
      const next = [entry, ...(Array.isArray(previous) ? previous : [])].slice(0, MAX_ENTRIES);
      localStorage.setItem(DIAGNOSTICS_KEY, JSON.stringify(next));
    } catch {
      // Storage may be full or blocked: reporting must never be the cause of a second throw.
    }
  }
}

function toEntry(error: unknown): DiagnosticsEntry {
  const at = new Date().toISOString();
  if (error instanceof Error) {
    return { at, message: error.message, stack: (error.stack ?? '').slice(0, 2000) };
  }
  return { at, message: typeof error === 'string' ? error : JSON.stringify(error ?? null) };
}
