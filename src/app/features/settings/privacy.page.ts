import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import { DownloadsRepository } from '../../core/services/downloads.repository';
import { HistoryService } from '../../core/services/history.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SettingRow } from '../../shared/ui/setting-row/setting-row';

/**
 * Privacy centre: what is stored, what is not, and the local controls that remove it.
 * The copy here matches what the code does — no analytics, no upload, no ad SDK.
 */
@Component({
  selector: 'hds-privacy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, PageHeader, SettingRow],
  template: `
    <div class="page">
      <hds-page-header
        [title]="i18n.t('privacy.title')"
        [subtitle]="i18n.t('privacy.subtitle')"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      <section class="card">
        <h2 class="card__title">{{ i18n.t('privacy.policyTitle') }}</h2>
        <p>{{ i18n.t('privacy.policyBody') }}</p>
        <h3>{{ i18n.t('privacy.localTitle') }}</h3>
        <p>{{ i18n.t('privacy.localBody') }}</p>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('privacy.permissionsTitle') }}</h2>
        <p>{{ i18n.t('privacy.permissionsBody') }}</p>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('privacy.storageTitle') }}</h2>
        <p>{{ i18n.t('privacy.storageBody') }}</p>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('privacy.adsTitle') }}</h2>
        <p>{{ i18n.t('privacy.adsBody') }}</p>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('privacy.controlsTitle') }}</h2>

        <hds-setting-row [title]="i18n.t('privacy.clearSearch')" icon="search">
          <hds-button size="sm" variant="secondary" [disabled]="!history.searchTerms().length" (pressed)="clearSearch()">
            {{ i18n.t('common.clear') }}
          </hds-button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('privacy.clearRecent')" icon="library">
          <hds-button size="sm" variant="secondary" [disabled]="!history.recentIds().length" (pressed)="clearRecent()">
            {{ i18n.t('common.clear') }}
          </hds-button>
        </hds-setting-row>

        <hds-setting-row
          [title]="i18n.t('privacy.clearDownloads')"
          [description]="i18n.t('privacy.clearDownloadsDesc')"
          icon="download"
        >
          <hds-button size="sm" variant="secondary" [disabled]="!downloads.count()" (pressed)="historyOpen.set(true)">
            {{ i18n.t('common.clear') }}
          </hds-button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('privacy.clearTemp')" icon="storage">
          <hds-button size="sm" variant="secondary" (pressed)="tempOpen.set(true)">
            {{ i18n.t('common.clear') }}
          </hds-button>
        </hds-setting-row>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('terms.title') }}</h2>
        <p>{{ i18n.t('terms.body') }}</p>
        <p class="note">{{ i18n.t('terms.thirdParty') }}</p>
      </section>

      <hds-dialog
        [(open)]="historyOpen"
        [title]="i18n.t('storage.historyTitle')"
        [message]="i18n.t('storage.historyBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.clear')"
        (confirm)="clearDownloads()"
      />

      <hds-dialog
        [(open)]="tempOpen"
        [title]="i18n.t('storage.tempTitle')"
        [message]="i18n.t('storage.tempBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.clear')"
        (confirm)="clearTemp()"
      />
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .card {
        background: var(--c-surface);
        border-radius: var(--r-md, 16px);
        padding: var(--sp-3);
        margin-block-end: var(--sp-3);
        display: flex;
        flex-direction: column;
        gap: var(--sp-2);
      }
      .card__title { font-size: var(--fs-sm); font-weight: var(--fw-semibold); color: var(--c-text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
      p { margin: 0; font-size: var(--fs-sm); color: var(--c-text-secondary); line-height: 1.55; }
      h3 { margin: var(--sp-2) 0 0; font-size: var(--fs-sm); color: var(--c-text-strong); }
      .note { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
    `,
  ],
})
export class PrivacyPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly history = inject(HistoryService);
  protected readonly downloads = inject(DownloadsRepository);
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly historyOpen = signal(false);
  protected readonly tempOpen = signal(false);

  constructor() {
    void this.downloads.load();
  }

  protected clearSearch(): void {
    this.history.clearSearchHistory();
    this.toast.show('privacy.cleared');
  }

  protected clearRecent(): void {
    this.history.clearRecentViews();
    this.toast.show('privacy.cleared');
  }

  protected async clearDownloads(): Promise<void> {
    this.historyOpen.set(false);
    for (const record of [...this.downloads.records()]) {
      await this.downloads.remove(record.id, false);
    }
    this.toast.show('storage.historyCleared');
  }

  protected async clearTemp(): Promise<void> {
    this.tempOpen.set(false);
    try {
      await this.engine.clearTemporaryFiles();
      this.toast.show('storage.tempCleared');
    } catch {
      this.toast.show('storage.unavailableTitle', { tone: 'error' });
    }
  }

  protected back(): void {
    void this.router.navigate(['/settings']);
  }
}
