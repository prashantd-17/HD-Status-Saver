import { InjectionToken } from '@angular/core';

import { STORAGE_KEYS } from '../core/constants';
import { DEFAULT_LANG, isLangCode, type LangCode } from './languages';
import type { TranslationDict } from './translations/en';

export interface InitialLocale {
  readonly lang: LangCode;
  readonly dict: TranslationDict;
}

/**
 * Provided by `main.ts` after the persisted/device language dictionary has loaded, so the
 * very first rendered frame is already in the user's language (no English flash).
 */
export const INITIAL_LOCALE = new InjectionToken<InitialLocale>('hds.initialLocale');

/**
 * Persisted choice wins; otherwise the first device language we support; otherwise English.
 * Kept dependency-free so it can run before the Angular injector exists.
 */
export function resolveInitialLanguage(): LangCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.language);
    if (isLangCode(saved)) return saved;
  } catch {
    // storage unavailable (private mode / blocked cookies) — fall through to device lang
  }

  if (typeof navigator !== 'undefined') {
    const candidates = [...(navigator.languages ?? []), navigator.language].filter(Boolean);
    for (const candidate of candidates) {
      const base = candidate.toLowerCase().split('-')[0];
      if (isLangCode(base)) return base;
    }
  }
  return DEFAULT_LANG;
}
