import type { NativeErrorCode } from '../native/status-saver.types';

export type EngineErrorCode = NativeErrorCode | 'DEMO_MODE' | 'UNKNOWN';

/** A failure with a stable code, so callers branch on codes and translate the text. */
export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    readonly detail?: string,
  ) {
    super(detail ?? code);
    this.name = 'EngineError';
  }
}

/** Normalises Capacitor rejections, DOM exceptions and unknown throws into one shape. */
export function toEngineError(error: unknown): EngineError {
  if (error instanceof EngineError) return error;
  const candidate = error as { code?: unknown; message?: unknown } | null;
  const code = typeof candidate?.code === 'string' ? candidate.code : 'UNKNOWN';
  const detail = typeof candidate?.message === 'string' ? candidate.message : undefined;
  return new EngineError(code as EngineErrorCode, detail);
}

export function isCancellation(error: unknown): boolean {
  const { code } = toEngineError(error);
  return code === 'PICKER_CANCELLED' || code === 'CANCELLED';
}

export function isPermissionLoss(error: unknown): boolean {
  const { code } = toEngineError(error);
  return code === 'FOLDER_PERMISSION_LOST' || code === 'NO_FOLDER_SELECTED' || code === 'READ_FAILED';
}
