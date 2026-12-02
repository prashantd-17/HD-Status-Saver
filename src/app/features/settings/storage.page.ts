import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import { DownloadsRepository } from '../../core/services/downloads.repository';
import { PreferencesService } from '../../core/services/preferences.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { TrashService } from '../../core/services/trash.service';
import type { DownloadRecordDto, StorageUsage } from '../../core/native/status-saver.types';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { StateView } from '../../shared/ui/state-view/state-view';
import { SettingRow } from '../../shared/ui/setting-row/setting-row';

interface DuplicateGroup {
  readonly key: string;
  readonly records: readonly DownloadRecordDto[];
  readonly bytes: number;
}

/**
 * Storage manager.
 *
 * Every figure comes from a real source: the download/creation records in the local
 * database, the trash table, the engine's cache report and the platform's free-space call.
 * When a source is unavailable the page says so instead of inventing a number.
 */
@Component({
  selector: 'hds-storage-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, PageHeader, SettingRow, StateView],
  template: `
    <div class="page">
      <hds-page-header
        [title]="i18n.t('storage.title')"
        [subtitle]="i18n.t('storage.subtitle')"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      @if (lowStorage()) {
        <div class="banner">
          <strong>{{ i18n.t('storage.lowTitle') }}</strong>
          <span>{{ i18n.t('storage.lowBody') }}</span>
        </div>
      }

      <section class="card">
        <h2 class="card__title">{{ i18n.t('storage.appMedia') }}</h2>
        <div class="stats">
          <div class="stat"><span>{{ i18n.t('storage.savedStatuses') }}</span><strong>{{ savedCount() }}</strong></div>
          <div class="stat"><span>{{ i18n.t('storage.images') }}</span><strong>{{ imageCount() }}</strong></div>
          <div class="stat"><span>{{ i18n.t('storage.videos') }}</span><strong>{{ videoCount() }}</strong></div>
          <div class="stat"><span>{{ i18n.t('storage.creations') }}</span><strong>{{ creationCount() }}</strong></div>
          <div class="stat"><span>{{ i18n.t('storage.trash') }}</span><strong>{{ trash.count() }}</strong></div>
          <div class="stat"><span>{{ i18n.t('storage.temp') }}</span><strong>{{ tempLabel() }}</strong></div>
        </div>
        <p class="total">
          {{ i18n.t('storage.appMedia') }}: <strong>{{ i18n.formatBytes(totalBytes()) }}</strong>
        </p>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('storage.free') }}</h2>
        @if (usage(); as storage) {
          <div class="stats">
            <div class="stat"><span>{{ i18n.t('storage.free') }}</span><strong>{{ i18n.formatBytes(storage.freeBytes) }}</strong></div>
            <div class="stat"><span>{{ i18n.t('storage.deviceTotal') }}</span><strong>{{ i18n.formatBytes(storage.totalBytes) }}</strong></div>
          </div>
          @if (storage.downloadFolder) {
            <p class="note">{{ i18n.t('settings.exportLocation') }}: {{ storage.downloadFolder }}</p>
          }
        } @else {
          <hds-state-view
            icon="alert"
            [title]="i18n.t('storage.unavailableTitle')"
            [message]="i18n.t('storage.unavailableBody')"
            tone="neutral"
          />
        }
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('storage.recalculate') }}</h2>
        <hds-setting-row [title]="i18n.t('storage.recalculate')" [description]="i18n.t('storage.subtitle')" icon="refresh">
          <hds-button size="sm" variant="secondary" [loading]="busy()" (pressed)="recalculate()">
            {{ i18n.t('storage.recalculate') }}
          </hds-button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('storage.temp')" [description]="i18n.t('storage.tempBody')" icon="storage">
          @if (tempBytes() > 0) {
            <hds-button size="sm" variant="secondary" (pressed)="tempOpen.set(true)">
              {{ i18n.t('common.clear') }}
            </hds-button>
          } @else {
            <span class="muted">{{ i18n.formatBytes(0) }}</span>
          }
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('storage.historyTitle')" [description]="i18n.t('storage.historyBody')" icon="download">
          <hds-button size="sm" variant="secondary" [disabled]="!downloads.count()" (pressed)="historyOpen.set(true)">
            {{ i18n.t('common.clear') }}
          </hds-button>
        </hds-setting-row>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('storage.duplicatesTitle') }}</h2>
        @if (duplicates().length) {
          <p class="note">{{ i18n.t('storage.duplicatesFound', { count: duplicateCount(), size: i18n.formatBytes(duplicateBytes()) }) }}</p>
          @for (group of duplicates(); track group.key) {
            <div class="row">
              <span class="row__name">{{ group.records[0].savedFileName }}</span>
              <span class="row__meta">{{ group.records.length }} · {{ i18n.formatBytes(group.bytes) }}</span>
              <hds-button size="sm" variant="secondary" (pressed)="selectDuplicate(group)">
                {{ i18n.t('common.select') }}
              </hds-button>
            </div>
          }
        } @else {
          <p class="note">{{ i18n.t('storage.duplicatesNone') }}</p>
        }
      </section>

      @if (largest().length) {
        <section class="card">
          <h2 class="card__title">{{ i18n.t('storage.largeTitle') }}</h2>
          <p class="note">{{ i18n.t('storage.largeBody') }}</p>
          @for (record of largest(); track record.id) {
            <div class="row">
              <span class="row__name">{{ record.savedFileName }}</span>
              <span class="row__meta">{{ i18n.formatBytes(record.fileSize) }}</span>
              <hds-button size="sm" variant="ghost" (pressed)="toggle(record.id)">{{ selectedLabel(record.id) }}</hds-button>
            </div>
          }
        </section>
      }

      @if (selected().size) {
        <section class="card card--action">
          <span>{{ i18n.t('storage.selectedBody', { count: selected().size }) }}</span>
          <hds-button variant="danger" (pressed)="deleteOpen.set(true)">{{ i18n.t('common.delete') }}</hds-button>
        </section>
      }

      <p class="note note--safe">{{ i18n.t('storage.sourceSafe') }}</p>
      <p class="note">{{ i18n.t('storage.externalNote') }}</p>

      <hds-dialog
        [(open)]="tempOpen"
        [title]="i18n.t('storage.tempTitle')"
        [message]="i18n.t('storage.tempBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.clear')"
        (confirm)="clearTemp()"
      />

      <hds-dialog
        [(open)]="historyOpen"
        [title]="i18n.t('storage.historyTitle')"
        [message]="i18n.t('storage.historyBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.clear')"
        (confirm)="clearHistory()"
      />

      <hds-dialog
        [(open)]="deleteOpen"
        tone="danger"
        [title]="i18n.t('storage.selectedTitle')"
        [message]="i18n.t('storage.selectedBody', { count: selected().size })"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.delete')"
        (confirm)="deleteSelected()"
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
      .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--sp-2); }
      .stat { display: flex; flex-direction: column; gap: 2px; background: var(--c-surface-muted); border-radius: var(--r-sm); padding: var(--sp-2); }
      .stat span { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .stat strong { font-size: var(--fs-md, 17px); color: var(--c-text-strong); }
      .total { margin: 0; font-size: var(--fs-sm); color: var(--c-text-secondary); }
      .note { margin: 0; font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .note--safe { color: var(--c-text-secondary); }
      .muted { color: var(--c-text-tertiary); font-size: var(--fs-sm); }
      .banner { background: var(--c-primary-soft); color: var(--c-on-primary-soft); border-radius: var(--r-sm); padding: var(--sp-2); display: flex; flex-direction: column; gap: 2px; margin-block-end: var(--sp-3); }
      .row { display: flex; align-items: center; gap: var(--sp-2); }
      .row__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .row__meta { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .card--action { flex-direction: row; align-items: center; justify-content: space-between; gap: var(--sp-2); }
    `,
  ],
})
export class StoragePage {
  protected readonly i18n = inject(TranslationService);
  protected readonly trash = inject(TrashService);
  protected readonly downloads = inject(DownloadsRepository);
  private readonly prefs = inject(PreferencesService);
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly storage = inject(StorageService);

  protected readonly usage = signal<StorageUsage | null>(null);
  protected readonly busy = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly tempOpen = signal(false);
  protected readonly historyOpen = signal(false);
  protected readonly deleteOpen = signal(false);

  protected readonly savedCount = computed(() => this.downloads.count());
  protected readonly creationCount = computed(
    () => this.downloads.records().filter((record) => record.creationCategory).length,
  );
  protected readonly imageCount = computed(
    () => this.downloads.records().filter((record) => record.mediaType === 'image').length,
  );
  protected readonly videoCount = computed(
    () => this.downloads.records().filter((record) => record.mediaType === 'video').length,
  );
  protected readonly totalBytes = computed(
    () => this.downloads.totalBytes() + this.trash.totalBytes() + this.tempBytes(),
  );
  protected readonly tempBytes = computed(() => this.usage()?.thumbnailCacheBytes ?? this.usage()?.cacheBytes ?? 0);
  protected readonly tempLabel = computed(() => this.i18n.formatBytes(this.tempBytes()));
  protected readonly lowStorage = computed(() => {
    const storage = this.usage();
    if (!storage || storage.totalBytes <= 0) return false;
    const ratio = storage.freeBytes / storage.totalBytes;
    return ratio < 0.1 || storage.freeBytes < 512 * 1024 * 1024;
  });

  protected readonly duplicates = computed<readonly DuplicateGroup[]>(() => {
    const groups = new Map<string, DownloadRecordDto[]>();
    for (const record of this.downloads.records()) {
      const key = `${record.savedFileName.toLowerCase()}::${record.fileSize}`;
      const list = groups.get(key);
      if (list) list.push(record);
      else groups.set(key, [record]);
    }
    return [...groups.entries()]
      .filter(([, records]) => records.length > 1)
      .map(([key, records]) => ({
        key,
        records,
        bytes: records.slice(1).reduce((total, record) => total + record.fileSize, 0),
      }));
  });

  protected readonly duplicateCount = computed(() =>
    this.duplicates().reduce((total, group) => total + group.records.length - 1, 0),
  );
  protected readonly duplicateBytes = computed(() =>
    this.duplicates().reduce((total, group) => total + group.bytes, 0),
  );

  protected readonly largest = computed(() =>
    [...this.downloads.records()].sort((a, b) => b.fileSize - a.fileSize).slice(0, 5),
  );

  constructor() {
    void this.recalculate();
  }

  protected async recalculate(): Promise<void> {
    this.busy.set(true);
    try {
      await Promise.all([this.downloads.load(), this.trash.load()]);
      await this.downloads.checkIntegrity(true);
      try {
        this.usage.set(await this.engine.storage());
      } catch {
        this.usage.set(null);
      }
      this.storage.writeJson('hds.storage.lastRecalculatedAt', Date.now());
      this.toast.show('storage.recalculated');
    } finally {
      this.busy.set(false);
    }
  }

  protected selectedLabel(id: string): string {
    return this.selected().has(id) ? this.i18n.t('common.yes') : this.i18n.t('common.select');
  }

  protected toggle(id: string): void {
    const next = new Set(this.selected());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selected.set(next);
  }

  /** Marks every record after the first in a duplicate group, so review stays explicit. */
  protected selectDuplicate(group: DuplicateGroup): void {
    const next = new Set(this.selected());
    for (const record of group.records.slice(1)) next.add(record.id);
    this.selected.set(next);
  }

  protected async clearTemp(): Promise<void> {
    this.tempOpen.set(false);
    try {
      await this.engine.clearTemporaryFiles();
      this.usage.set(await this.engine.storage());
      this.toast.show('storage.tempCleared');
    } catch {
      this.toast.show('storage.unavailableTitle', { tone: 'error' });
    }
  }

  protected async clearHistory(): Promise<void> {
    this.historyOpen.set(false);
    const records = [...this.downloads.records()];
    for (const record of records) {
      await this.downloads.remove(record.id, false);
    }
    this.selected.set(new Set());
    this.toast.show('storage.historyCleared');
  }

  protected async deleteSelected(): Promise<void> {
    this.deleteOpen.set(false);
    const ids = [...this.selected()];
    let removed = 0;
    for (const id of ids) {
      const outcome = await this.downloads.remove(id, true);
      if (outcome.removed) removed += 1;
    }
    this.selected.set(new Set());
    if (removed) this.toast.show('storage.removed');
    else this.toast.show('toast.fileGone', { tone: 'error' });
    await this.recalculate();
  }

  protected back(): void {
    void this.router.navigate(['/settings']);
  }
}
