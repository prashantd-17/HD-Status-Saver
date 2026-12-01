import { Injectable, computed, effect, inject, isDevMode, signal } from '@angular/core';

import { STORAGE_KEYS } from '../core/constants';
import { StorageService } from '../core/services/storage.service';
import { en, loadDictionary, type TranslationDict } from './dictionaries';
import { INITIAL_LOCALE, resolveInitialLanguage } from './initial-locale';
import type { TranslationKey } from './translations/en';
import { LANGUAGES, getLanguage, type LangCode } from './languages';

export type TranslationParams = Record<string, string | number>;

/** English singular overrides — only English inflects nouns after a numeral here. */
const EN_SINGULAR: Partial<Record<TranslationKey, string>> = {
  'common.items': '{count} item',
  'meta.itemCount': '{count} item',
  'tools.resultCount': '{count} tool',
  'studio.toolCount': '{count} tool',
  'library.resultsCount': '{count} result',
  'library.shortcut.collectionsMeta': '{count} group',
  'library.shortcut.deletedMeta': '{count} item',
  'library.selectedCount': '{count} selected',
  'statuses.selectedCount': '{count} selected',
};

/**
 * Runtime internationalisation.
 *
 * - Angular's built-in i18n is build-time only, so a signal-based runtime dictionary is
 *   used instead: switching language re-renders instantly with no reload.
 * - `document.lang` / `document.dir` are kept in sync so RTL (Urdu) and script-specific
 *   typography work from CSS alone.
 * - Reads are synchronous and typed: a missing key is a compile error.
 */
@Injectable({ providedIn: 'root' })
export class TranslationService {
  private readonly storage = inject(StorageService);
  private readonly initial = inject(INITIAL_LOCALE, { optional: true });

  private readonly _lang = signal<LangCode>(this.initial?.lang ?? resolveInitialLanguage());
  private readonly _dict = signal<TranslationDict>(this.initial?.dict ?? en);
  private readonly numberFormats = new Map<string, Intl.NumberFormat>();
  private readonly dateFormats = new Map<string, Intl.DateTimeFormat>();

  readonly languages = LANGUAGES;
  readonly lang = this._lang.asReadonly();
  readonly meta = computed(() => getLanguage(this._lang()));
  readonly locale = computed(() => this.meta().locale);
  readonly dir = computed(() => this.meta().dir);
  readonly isRtl = computed(() => this.dir() === 'rtl');

  constructor() {
    effect(() => {
      const meta = this.meta();
      if (typeof document === 'undefined') return;
      document.documentElement.setAttribute('lang', meta.code);
      document.documentElement.setAttribute('dir', meta.dir);
    });
  }

  /** Translate a key, interpolating `{placeholders}`. */
  readonly t = (key: TranslationKey, params?: TranslationParams): string => {
    const count = params?.['count'];
    let template = this._dict()[key];

    if (this._lang() === 'en' && count === 1) {
      template = EN_SINGULAR[key] ?? template;
    }

    if (template === undefined) {
      if (isDevMode()) console.warn(`[i18n] missing key "${key}" for ${this._lang()}`);
      return (en[key] as string | undefined) ?? key;
    }

    if (!params) return template;

    return template.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name];
      if (value === undefined) return match;
      return typeof value === 'number' ? this.formatNumber(value) : value;
    });
  };

  /**
   * Switches language. The target dictionary is loaded first (a small lazy chunk after
   * the first switch), so the UI flips in one frame instead of mixing two languages.
   * Returns the code actually applied — a failed load keeps the current language.
   */
  async setLanguage(code: LangCode): Promise<LangCode> {
    if (code === this._lang()) return code;

    try {
      const dict = await loadDictionary(code);
      this._dict.set(dict);
    } catch (error) {
      console.error('[i18n] could not load dictionary', code, error);
      return this._lang();
    }

    this._lang.set(code);
    this.storage.write(STORAGE_KEYS.language, code);
    return code;
  }

  /** Number formatting with Indian grouping and Western numerals for cross-language clarity. */
  formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
    const cacheKey = `${this.locale()}|${JSON.stringify(options)}`;
    let formatter = this.numberFormats.get(cacheKey);
    if (!formatter) {
      formatter = new Intl.NumberFormat(this.locale(), { numberingSystem: 'latn', ...options });
      this.numberFormats.set(cacheKey, formatter);
    }
    return formatter.format(value);
  }

  formatDate(value: Date | string, options?: Intl.DateTimeFormatOptions): string {
    const date = typeof value === 'string' ? new Date(value) : value;
    const opts: Intl.DateTimeFormatOptions = options ?? {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    };
    const cacheKey = `${this.locale()}|${JSON.stringify(opts)}`;
    let formatter = this.dateFormats.get(cacheKey);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(this.locale(), { numberingSystem: 'latn', ...opts });
      this.dateFormats.set(cacheKey, formatter);
    }
    return formatter.format(date);
  }

  formatTime(value: Date | string): string {
    return this.formatDate(value, { hour: 'numeric', minute: '2-digit' });
  }

  /** "Just now", "12 min ago", "Yesterday", then an absolute date. */
  relativeTime(value: Date | string): string {
    const date = typeof value === 'string' ? new Date(value) : value;
    const diffMs = Date.now() - date.getTime();
    const minutes = Math.floor(diffMs / 60000);

    if (minutes < 1) return this.t('time.justNow');
    if (minutes < 60) return this.t('time.minutes', { count: minutes });

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return this.t('time.hours', { count: hours });

    const days = Math.floor(hours / 24);
    if (days === 1) return this.t('time.yesterday');
    if (days < 7) return this.t('time.days', { count: days });

    return this.formatDate(date);
  }

  /** 1536 → "1.5 KB" (units stay Latin, matching system file managers). */
  formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    const formatted = this.formatNumber(value, {
      minimumFractionDigits: value < 10 && unit > 0 ? 1 : 0,
      maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0,
    });
    return `${formatted} ${units[unit]}`;
  }

  /** 45 → "0:45", 95 → "1:35". */
  formatDuration(totalSeconds: number): string {
    const seconds = Math.max(0, Math.round(totalSeconds));
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  formatGreeting(date = new Date()): string {
    const hour = date.getHours();
    if (hour < 12) return this.t('home.greeting.morning');
    if (hour < 17) return this.t('home.greeting.afternoon');
    return this.t('home.greeting.evening');
  }

}
