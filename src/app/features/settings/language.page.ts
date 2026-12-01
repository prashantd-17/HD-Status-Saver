import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import { LANGUAGES, type LangCode, type LanguageMeta } from '../../i18n/languages';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';
import { StateView } from '../../shared/ui/state-view/state-view';

/** Script-specific font variable per language, so every name renders in its own script. */
const SCRIPT_FONT: Record<LangCode, string> = {
  en: 'var(--font-latin)',
  hi: 'var(--font-devanagari)',
  mr: 'var(--font-devanagari)',
  bn: 'var(--font-bengali)',
  te: 'var(--font-telugu)',
  ta: 'var(--font-tamil)',
  gu: 'var(--font-gujarati)',
  kn: 'var(--font-kannada)',
  ml: 'var(--font-malayalam)',
  pa: 'var(--font-gurmukhi)',
  ur: 'var(--font-arabic)',
};

/**
 * Language picker.
 * Switching is instant (signal-driven dictionary), persisted locally, and flips the
 * document direction for Urdu without a reload. Each language name is rendered in its
 * own script and font so it is readable to the person looking for it.
 */
@Component({
  selector: 'app-language-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, PageHeader, SearchField, StateView],
  templateUrl: './language.page.html',
  styleUrl: './language.page.scss',
})
export class LanguagePage {
  protected readonly i18n = inject(TranslationService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly query = signal('');
  protected readonly languages = LANGUAGES;

  protected readonly results = computed<readonly LanguageMeta[]>(() => {
    const query = this.query().trim().toLowerCase();
    if (!query) return this.languages;
    return this.languages.filter(
      (language) =>
        language.nativeName.toLowerCase().includes(query) ||
        language.englishName.toLowerCase().includes(query) ||
        language.code.includes(query) ||
        language.script.toLowerCase().includes(query),
    );
  });

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected fontFor(language: LanguageMeta): string {
    return SCRIPT_FONT[language.code];
  }

  protected isCurrent(language: LanguageMeta): boolean {
    return this.i18n.lang() === language.code;
  }

  protected async select(language: LanguageMeta): Promise<void> {
    if (this.isCurrent(language)) return;
    const applied = await this.i18n.setLanguage(language.code);
    if (applied === language.code) this.toast.show('settings.langChanged');
  }

  protected back(): void {
    void this.router.navigate(['/settings']);
  }
}
