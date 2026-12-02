import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { APP_PHASE, APP_VERSION } from '../../core/constants';
import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import { FAQ_ENTRIES } from '../../core/support/faq.data';
import { SUPPORT_CONFIG, SUPPORT_MAILTO_READY } from '../../core/support/support.config';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';
import { SettingRow } from '../../shared/ui/setting-row/setting-row';

/**
 * Help centre + About.
 *
 * The feedback path never pretends to reach a server: the message is composed locally and
 * handed to the system share sheet (or an email intent when a support address is
 * configured). FAQ answers describe this build, quirks included.
 */
@Component({
  selector: 'hds-help-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, PageHeader, SearchField, SettingRow],
  template: `
    <div class="page">
      <hds-page-header
        [title]="pageTitle()"
        [subtitle]="i18n.t('help.subtitle')"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      <hds-search-field
        [(value)]="query"
        [placeholder]="i18n.t('help.searchPlaceholder')"
        [ariaLabel]="i18n.t('help.searchPlaceholder')"
        [clearLabel]="i18n.t('common.clear')"
      />

      <section class="card">
        <h2 class="card__title">{{ i18n.t('help.faq') }}</h2>
        @if (entries().length) {
          @for (entry of entries(); track entry.id) {
            <div class="faq">
              <button type="button" class="faq__q" [attr.aria-expanded]="openId() === entry.id" (click)="toggle(entry.id)">
                <span>{{ text(entry.questionKey) }}</span>
                <span class="faq__chevron" aria-hidden="true">{{ openId() === entry.id ? '−' : '+' }}</span>
              </button>
              @if (openId() === entry.id) {
                <p class="faq__a">{{ text(entry.answerKey) }}</p>
              }
            </div>
          }
        } @else {
          <p class="note">{{ i18n.t('help.noResults') }}</p>
        }
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('help.reportProblem') }}</h2>
        <p class="note">{{ i18n.t('help.reportBody') }}</p>
        <hds-button variant="primary" [block]="true" icon="share" (pressed)="shareFeedback()">
          {{ i18n.t('help.reportProblem') }}
        </hds-button>
        @if (mailReady) {
          <hds-button variant="secondary" [block]="true" icon="text" (pressed)="emailFeedback()">
            {{ i18n.t('help.emailAction') }}
          </hds-button>
        } @else {
          <p class="note">{{ i18n.t('help.noContact') }}</p>
        }
        <hds-button variant="ghost" [block]="true" icon="copy" (pressed)="copyInfo()">
          {{ i18n.t('help.copyInfo') }}
        </hds-button>
        <hds-button variant="ghost" [block]="true" icon="share" (pressed)="shareApp()">
          {{ i18n.t('help.shareApp') }}
        </hds-button>
      </section>

      <section class="card" id="about">
        <h2 class="card__title">{{ i18n.t('about.title') }}</h2>
        <hds-setting-row [title]="i18n.t('common.appName')" [description]="i18n.t('common.tagline')" icon="info" />
        <hds-setting-row [title]="i18n.t('settings.version')" [description]="versionLine" icon="info" />
        <hds-setting-row [title]="i18n.t('about.build')" [description]="buildLine" icon="info" />
        <hds-setting-row [title]="i18n.t('about.copyright', { year: year })" icon="info" />
        <hds-setting-row [title]="i18n.t('about.ackTitle')" [description]="i18n.t('about.ackBody')" icon="shield" />
        <hds-setting-row [title]="i18n.t('settings.licenses')" [description]="i18n.t('about.licensesBody')" icon="text" />
        <hds-setting-row [title]="i18n.t('about.privacy')" [description]="i18n.t('privacy.subtitle')" icon="shield">
          <hds-button size="sm" variant="secondary" (pressed)="openPrivacy()">{{ i18n.t('common.more') }}</hds-button>
        </hds-setting-row>
      </section>

      <p class="note note--center">{{ i18n.t('terms.thirdParty') }}</p>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .card {
        background: var(--c-surface);
        border-radius: var(--r-md, 16px);
        padding: var(--sp-3);
        margin-block: var(--sp-3);
        display: flex;
        flex-direction: column;
        gap: var(--sp-2);
      }
      .card__title { font-size: var(--fs-sm); font-weight: var(--fw-semibold); color: var(--c-text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
      .faq { border-block-end: 1px solid var(--c-line, rgba(0, 0, 0, 0.08)); }
      .faq:last-child { border-block-end: 0; }
      .faq__q {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--sp-2);
        background: transparent;
        border: 0;
        padding: var(--sp-2) 0;
        font: inherit;
        font-weight: var(--fw-semibold);
        color: var(--c-text-strong);
        text-align: start;
        min-height: 48px;
      }
      .faq__chevron { color: var(--c-text-tertiary); }
      .faq__a { margin: 0 0 var(--sp-2); font-size: var(--fs-sm); color: var(--c-text-secondary); line-height: 1.6; }
      .note { margin: 0; font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .note--center { text-align: center; margin-block-start: var(--sp-3); }
    `,
  ],
})
export class HelpPage implements AfterViewInit {
  protected readonly i18n = inject(TranslationService);
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly query = signal('');
  protected readonly openId = signal<string | null>(null);
  protected readonly mailReady = SUPPORT_MAILTO_READY;
  protected readonly year = SUPPORT_CONFIG.copyrightYear;
  protected readonly versionLine = `${APP_VERSION} · ${APP_PHASE}`;
  protected readonly buildLine = `${APP_VERSION} (${APP_PHASE})`;

  /** `/settings/about` deep-links into the About card of this page. */
  private readonly focusedOnAbout = this.route.snapshot.data['focus'] === 'about';

  protected readonly pageTitle = computed(() =>
    this.focusedOnAbout ? this.i18n.t('about.title') : this.i18n.t('help.title'),
  );

  ngAfterViewInit(): void {
    if (this.focusedOnAbout) {
      document.getElementById('about')?.scrollIntoView({ block: 'start' });
    }
  }

  protected readonly entries = computed(() => {
    const term = this.query().trim().toLowerCase();
    if (!term) return FAQ_ENTRIES;
    return FAQ_ENTRIES.filter((entry) => {
      const question = this.i18n.t(entry.questionKey).toLowerCase();
      const answer = this.i18n.t(entry.answerKey).toLowerCase();
      return question.includes(term) || answer.includes(term);
    });
  });

  protected text(key: TranslationKey): string {
    return this.i18n.t(key);
  }

  protected toggle(id: string): void {
    this.openId.set(this.openId() === id ? null : id);
  }

  protected shareApp(): void {
    const message = `${this.i18n.t('common.appName')} — ${this.i18n.t('common.tagline')}`;
    void this.share(message, this.i18n.t('help.shareApp'));
  }

  protected copyInfo(): void {
    const info = `${this.i18n.t('common.appName')} ${this.versionLine}`;
    void this.share(info, this.i18n.t('help.copyInfo')).then((ok) =>
      ok ? this.toast.show('toast.copied') : this.toast.show('toast.copyFailed', { tone: 'error' }),
    );
  }

  protected shareFeedback(): void {
    const body = [
      `${this.i18n.t('common.appName')} ${this.versionLine}`,
      '',
      this.i18n.t('help.reportBody'),
      '',
      '---',
    ].join('\n');
    void this.share(body, this.i18n.t('help.messageSubject')).then((ok) => {
      if (ok) this.toast.show('help.feedbackReady');
      else this.toast.show('help.noContact', { tone: 'error' });
    });
  }

  protected emailFeedback(): void {
    const subject = encodeURIComponent(this.i18n.t('help.messageSubject'));
    const body = encodeURIComponent(`${this.i18n.t('common.appName')} ${this.versionLine}\n\n`);
    if (typeof window !== 'undefined') {
      window.location.href = `mailto:${SUPPORT_CONFIG.email}?subject=${subject}&body=${body}`;
    }
  }

  protected openPrivacy(): void {
    void this.router.navigate(['/settings/privacy']);
  }

  protected back(): void {
    void this.router.navigate(['/settings']);
  }

  private async share(text: string, subject: string): Promise<boolean> {
    try {
      return await this.engine.shareText(text, subject);
    } catch {
      return false;
    }
  }
}
