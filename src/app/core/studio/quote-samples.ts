import type { TranslationKey } from '../../i18n/translations/en';

/** Bundled quotes — ours, translated, never fetched from an API. */
export interface QuoteSample {
  readonly id: string;
  readonly textKey: TranslationKey;
  readonly authorKey: TranslationKey;
}

export const QUOTE_SAMPLES: readonly QuoteSample[] = [
  { id: 'q1', textKey: 'quote.sample.one', authorKey: 'quote.author.one' },
  { id: 'q2', textKey: 'quote.sample.two', authorKey: 'quote.author.two' },
  { id: 'q3', textKey: 'quote.sample.three', authorKey: 'quote.author.three' },
];
