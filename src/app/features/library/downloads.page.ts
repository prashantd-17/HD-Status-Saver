import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { DownloadsRepository } from '../../core/services/downloads.repository';
import { PreferencesService } from '../../core/services/preferences.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { StateView } from '../../shared/ui/state-view/state-view';

/**
 * Download history.
 *
 * The list is the local database of files this app wrote. Records whose file vanished are
 * reported as missing rather than "failed to download", because that is what is known.
 * Transfers run as a single native operation, so there is no cancel button — the page says
 * so instead of offering a control that would do nothing.
 */
@Component({
  selector: 'hds-downloads-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, PageHeader, StateView],
  template: `
    <div class="page">
      <hds-page-header
        [title]="i18n.t('downloads.title')"
        [subtitle]="i18n.t('downloads.subtitle')"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      @if (records().length) {
        <div class="row row--head">
          <span>{{ i18n.t('downloads.completed') }}: {{ records().length }}</span>
          <span>{{ i18n.formatBytes(totalBytes()) }}</span>
        </div>

        <div class="list">
          @for (record of records(); track record.id) {
            <div class="row">
              <div class="row__text">
                <span class="row__name">{{ record.savedFileName }}</span>
                <span class="row__meta">
                  {{ i18n.formatBytes(record.fileSize) }} · {{ dateLabel(record.downloadedAt) }}
                  @if (isStale(record.id)) { · {{ i18n.t('toast.fileGone') }} }
                </span>
              </div>
              <hds-button size="sm" variant="ghost" (pressed)="askRemove(record.id, false)">
                {{ i18n.t('storage.historyBody') }}
              </hds-button>
              <hds-button size="sm" variant="ghost" (pressed)="askRemove(record.id, true)">
                {{ i18n.t('common.delete') }}
              </hds-button>
            </div>
          }
        </div>

        <p class="note">{{ i18n.t('downloads.cancelUnsupported') }}</p>
        <p class="note">{{ i18n.t('downloads.failedBody') }}</p>
        <hds-button variant="secondary" [block]="true" icon="refresh" [loading]="busy()" (pressed)="verify()">
          {{ i18n.t('downloads.retryAll') }}
        </hds-button>
        <hds-button variant="ghost" [block]="true" (pressed)="clearOpen.set(true)">{{ i18n.t('downloads.clearHistory') }}</hds-button>
      } @else {
        <hds-state-view icon="download" [title]="i18n.t('downloads.emptyTitle')" [message]="i18n.t('downloads.emptyBody')" />
      }

      <p class="note note--policy">{{ i18n.t('settings.duplicatesDesc') }}: {{ duplicateLabel() }}</p>

      <hds-dialog
        [(open)]="clearOpen"
        [title]="i18n.t('storage.historyTitle')"
        [message]="i18n.t('storage.historyBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.clear')"
        (confirm)="clearHistory()"
      />

      <hds-dialog
        [(open)]="removeOpen"
        tone="danger"
        [title]="i18n.t('trash.confirmTitle')"
        [message]="removeFile() ? i18n.t('library.deleteFileBody') : i18n.t('storage.historyBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="removeFile() ? i18n.t('common.delete') : i18n.t('common.clear')"
        (confirm)="confirmRemove()"
      />
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .list { display: flex; flex-direction: column; gap: var(--sp-2); margin-block: var(--sp-2); }
      .row { display: flex; align-items: center; gap: var(--sp-1); background: var(--c-surface); border-radius: var(--r-sm); padding: var(--sp-1) var(--sp-2); }
      .row--head { justify-content: space-between; font-size: var(--fs-xs); color: var(--c-text-tertiary); background: transparent; }
      .row__text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .row__name { font-weight: var(--fw-semibold); color: var(--c-text-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .row__meta { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .note { font-size: var(--fs-xs); color: var(--c-text-tertiary); margin-block: 0 var(--sp-2); }
      .note--policy { margin-block-start: var(--sp-3); }
    `,
  ],
})
export class DownloadsPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly downloads = inject(DownloadsRepository);
  private readonly prefs = inject(PreferencesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly records = this.downloads.records;
  protected readonly staleIds = this.downloads.staleIds;
  protected readonly totalBytes = this.downloads.totalBytes;
  protected readonly busy = signal(false);
  protected readonly clearOpen = signal(false);
  protected readonly removeOpen = signal(false);
  private readonly pendingId = signal<string | null>(null);
  protected readonly removeFile = signal(false);

  protected readonly duplicateLabel = computed(() =>
    ({
      ask: this.i18n.t('settings.duplicates.ask'),
      skip: this.i18n.t('settings.duplicates.skip'),
      keep: this.i18n.t('settings.duplicates.keep'),
    })[this.prefs.current.duplicatePolicy],
  );

  constructor() {
    void this.downloads.load();
  }

  protected dateLabel(timestamp: number): string {
    return this.i18n.formatDate(new Date(timestamp));
  }

  protected isStale(id: string): boolean {
    return this.staleIds().includes(id);
  }

  protected async verify(): Promise<void> {
    this.busy.set(true);
    try {
      const stale = await this.downloads.checkIntegrity(true);
      this.toast.show(stale ? 'toast.fileGone' : 'downloads.completed');
    } finally {
      this.busy.set(false);
    }
  }

  protected askRemove(id: string, deleteFile: boolean): void {
    this.pendingId.set(id);
    this.removeFile.set(deleteFile);
    this.removeOpen.set(true);
  }

  protected async confirmRemove(): Promise<void> {
    const id = this.pendingId();
    this.removeOpen.set(false);
    if (!id) return;
    const outcome = await this.downloads.remove(id, this.removeFile());
    this.toast.show(outcome.fileDeleted ? 'toast.fileDeleted' : 'toast.removedFromHistory');
    this.pendingId.set(null);
  }

  protected async clearHistory(): Promise<void> {
    this.clearOpen.set(false);
    for (const record of [...this.records()]) {
      await this.downloads.remove(record.id, false);
    }
    this.toast.show('downloads.historyCleared');
  }

  protected back(): void {
    void this.router.navigate(['/library']);
  }
}
