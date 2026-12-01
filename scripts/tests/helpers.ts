import { errorKeyFor } from '../../src/app/core/native/error-keys';

/** True when a native code resolves to a dictionary key (copy exists in all locales). */
export function errorKeyIsMapped(code: string): boolean {
  const key = errorKeyFor(code);
  return typeof key === 'string' && key.startsWith('error.');
}
