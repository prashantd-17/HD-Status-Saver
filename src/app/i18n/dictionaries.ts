import type { LangCode } from './languages';
import { en, type TranslationDict } from './translations/en';

/**
 * Dictionary loading strategy.
 *
 * English ships in the initial bundle (it is the fallback and the reference dictionary).
 * Every other language is a lazily imported chunk: the first launch stays light, and a
 * language switch loads exactly one small chunk. `setLanguage()` awaits the load before
 * switching, so the UI never renders a half-translated frame.
 */
export const DICTIONARY_LOADERS: Record<LangCode, () => Promise<TranslationDict>> = {
  en: () => Promise.resolve(en),
  hi: () => import('./translations/hi').then((module) => module.hi),
  mr: () => import('./translations/mr').then((module) => module.mr),
  bn: () => import('./translations/bn').then((module) => module.bn),
  te: () => import('./translations/te').then((module) => module.te),
  ta: () => import('./translations/ta').then((module) => module.ta),
  gu: () => import('./translations/gu').then((module) => module.gu),
  kn: () => import('./translations/kn').then((module) => module.kn),
  ml: () => import('./translations/ml').then((module) => module.ml),
  pa: () => import('./translations/pa').then((module) => module.pa),
  ur: () => import('./translations/ur').then((module) => module.ur),
};

export function loadDictionary(code: LangCode): Promise<TranslationDict> {
  return DICTIONARY_LOADERS[code]();
}

export { en };
export type { TranslationDict };
