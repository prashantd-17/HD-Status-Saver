import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import { TrashService } from '../../core/services/trash.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../i18n/translation.service';
import type { TrashRecordDto } from '../../core/native/status-saver.types';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { StateView } from '../../shared/ui/state-view/state-view';

/**
 * Recently Deleted.
 *
 * Only files the app itself saved are moved here, and only when the platform can actually
 * hold them. The page states the retention window and never claims that a file the app no
 * longer has can be recovered.
 */
@Component({
  selector: 'hds-trash-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, PageHeader, StateView],
  template: `
    <div class="page">
      <hds-page-header
        [title]="i18n.t('trash.title')"
        [subtitle]="i18n.t('trash.subtitle')"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      @if (!native) {
        <hds-state-view
          icon="trash"
          [title]="i18n.t('trash.unavailableTitle')"
          [message]="i18n.t('trash.unavailableBody')"
        />
      } @else {
        <p class="note">{{ i18n.t('trash.retentionNote', { days: trash.retentionDays() }) }}</p>

        @if (items().length) {
          <div class="list">
            @for (record of items(); track record.id) {
              <div class="row">
                <div class="row__text">
                  <span class="row__name">{{ record.fileName }}</span>
                  <span class="row__meta">
                    {{ i18n.formatBytes(record.fileSize) }} · {{ expiryLabel(record) }}
                  </span>
                </div>
                <hds-button size="sm" variant="secondary" (pressed)="restore(record)">{{ i18n.t('common.restore') }}</hds-button>
                <hds-button size="sm" variant="ghost" (pressed)="askDelete(record)">{{ i18n.t('trash.deleteForever') }}</hds-button>
              </div>
            }
          </div>
          <hds-button variant="danger" [block]="true" (pressed)="emptyOpen.set(true)">{{ i18n.t('trash.emptyAction') }}</hds-button>
          <p class="note">{{ i18n.t('trash.notRecoverable') }}</p>
        } @else {
          <hds-state-view icon="trash" [title]="i18n.t('trash.emptyTitle')" [message]="i18n.t('trash.emptyBody')" />
        }
      }

      <hds-dialog
        [(open)]="deleteOpen"
        tone="danger"
        [title]="i18n.t('trash.confirmTitle')"
        [message]="i18n.t('trash.confirmBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('trash.deleteForever')"
        (confirm)="confirmDelete()"
      />

      <hds-dialog
        [(open)]="emptyOpen"
        tone="danger"
        [title]="i18n.t('trash.confirmEmptyTitle')"
        [message]="i18n.t('trash.confirmEmptyBody', { count: items().length })"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('trash.emptyAction')"
        (confirm)="empty()"
      />
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .list { display: flex; flex-direction: column; gap: var(--sp-2); margin-block-end: var(--sp-3); }
      .row { display: flex; align-items: center; gap: var(--sp-1); background: var(--c-surface); border-radius: var(--r-sm); padding: var(--sp-2); }
      .row__text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .row__name { font-weight: var(--fw-semibold); color: var(--c-text-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .row__meta { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .note { font-size: var(--fs-xs); color: var(--c-text-tertiary); margin-block: 0 var(--sp-2); }
    `,
  ],
})
export class TrashPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly trash = inject(TrashService);
  protected readonly native = inject(MEDIA_ENGINE).isNative;
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly items = this.trash.items;
  protected readonly deleteOpen = signal(false);
  protected readonly emptyOpen = signal(false);
  private readonly pending = signal<TrashRecordDto | null>(null);

  constructor() {
    void this.trash.load();
  }

  protected expiryLabel(record: TrashRecordDto): string {
    return this.i18n.t('trash.expires', { date: this.i18n.formatDate(new Date(record.expiresAt)) });
  }

  protected restore(record: TrashRecordDto): void {
    void this.trash.restore(record.id);
  }

  protected askDelete(record: TrashRecordDto): void {
    this.pending.set(record);
    this.deleteOpen.set(true);
  }

  protected async confirmDelete(): Promise<void> {
    const target = this.pending();
    this.deleteOpen.set(false);
    if (!target) return;
    const ok = await this.trash.deleteForever(target.id);
    if (ok) this.toast.show('trash.deletedToast');
    this.pending.set(null);
  }

  protected async empty(): Promise<void> {
    this.emptyOpen.set(false);
    const removed = await this.trash.empty();
    this.toast.show(removed ? 'trash.emptyToast' : 'trash.emptyTitle');
  }

  protected back(): void {
    void this.router.navigate(['/library']);
  }
}
