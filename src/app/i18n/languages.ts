/**
 * Supported languages.
 *
 * `nativeName` is what users see in the language picker — people find their own
 * language fastest when it is written in that language.
 * `locale` powers Intl formatting (dates, numbers, plural rules).
 */
export type LangCode =
  | 'en'
  | 'hi'
  | 'mr'
  | 'bn'
  | 'te'
  | 'ta'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'ur';

export type TextDirection = 'ltr' | 'rtl';

export interface LanguageMeta {
  readonly code: LangCode;
  /** Name of the language in that language. */
  readonly nativeName: string;
  /** English name, used as a searchable secondary label. */
  readonly englishName: string;
  /** BCP-47 locale for Intl date/number formatting. */
  readonly locale: string;
  readonly dir: TextDirection;
  /** Script label for the picker, e.g. "Devanagari". */
  readonly script: string;
}

export const LANGUAGES: readonly LanguageMeta[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', locale: 'en-IN', dir: 'ltr', script: 'Latin' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', locale: 'hi-IN', dir: 'ltr', script: 'Devanagari' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', locale: 'mr-IN', dir: 'ltr', script: 'Devanagari' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', locale: 'bn-IN', dir: 'ltr', script: 'Bengali' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', locale: 'te-IN', dir: 'ltr', script: 'Telugu' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', locale: 'ta-IN', dir: 'ltr', script: 'Tamil' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', locale: 'gu-IN', dir: 'ltr', script: 'Gujarati' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', locale: 'kn-IN', dir: 'ltr', script: 'Kannada' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', locale: 'ml-IN', dir: 'ltr', script: 'Malayalam' },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', locale: 'pa-IN', dir: 'ltr', script: 'Gurmukhi' },
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', locale: 'ur-IN', dir: 'rtl', script: 'Arabic' },
];

export const DEFAULT_LANG: LangCode = 'en';

export const LANG_CODES = LANGUAGES.map((l) => l.code);

export function isLangCode(value: unknown): value is LangCode {
  return typeof value === 'string' && LANG_CODES.includes(value as LangCode);
}

export function getLanguage(code: LangCode): LanguageMeta {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}
