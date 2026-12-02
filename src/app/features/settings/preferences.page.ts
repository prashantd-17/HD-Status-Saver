import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { PreferencesService, type TrashRetention } from '../../core/services/preferences.service';
import { AppLockService } from '../../core/services/app-lock.service';
import { NotificationsService } from '../../core/services/notifications.service';
import { ToastService } from '../../core/services/toast.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { TranslationService } from '../../i18n/translation.service';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SettingRow } from '../../shared/ui/setting-row/setting-row';
import { Toggle } from '../../shared/ui/toggle/toggle';

const IMAGE_STEPS = [70, 80, 92, 100];
const RETENTIONS: readonly TrashRetention[] = [7, 14, 30];

/**
 * Every preference the app stores, in one place. Each row changes behaviour immediately;
 * nothing here is decorative.
 */
@Component({
  selector: 'hds-preferences-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, Button, Dialog, PageHeader, SettingRow, Toggle],
  template: `
    <div class="page">
      <hds-page-header
        [title]="i18n.t('settings.title')"
        [subtitle]="i18n.t('settings.generalDesc')"
        [showBack]="true"
        [backLabel]="i18n.t('common.back')"
        (back)="back()"
      />

      <section class="card">
        <h2 class="card__title">{{ i18n.t('settings.general') }}</h2>

        <hds-setting-row [title]="i18n.t('settings.autoRefresh')" [description]="i18n.t('settings.autoRefreshDesc')" icon="refresh">
          <hds-toggle
            [checked]="prefs.current.autoRefresh"
            [label]="i18n.t('settings.autoRefresh')"
            (checkedChange)="set('autoRefresh', $event)"
          />
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.defaultView')" [description]="i18n.t('settings.defaultViewDesc')" icon="grid">
          <button type="button" class="value" (click)="cycleView()">
            {{ prefs.current.defaultView === 'grid' ? i18n.t('settings.defaultView.grid') : i18n.t('settings.defaultView.list') }}
          </button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.confirmDelete')" [description]="i18n.t('settings.confirmDeleteDesc')" icon="trash">
          <hds-toggle
            [checked]="prefs.current.confirmDelete"
            [label]="i18n.t('settings.confirmDelete')"
            (checkedChange)="set('confirmDelete', $event)"
          />
        </hds-setting-row>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('settings.media') }}</h2>

        <hds-setting-row [title]="i18n.t('settings.imageQuality')" [description]="i18n.t('settings.imageQualityDesc')" icon="image">
          <button type="button" class="value" (click)="cycleImageQuality()">{{ prefs.current.imageQuality }}%</button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.videoQuality')" [description]="i18n.t('settings.videoQualityDesc')" icon="video">
          <button type="button" class="value" (click)="cycleVideoQuality()">
            {{ videoQualityLabel() }}
          </button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.videoResolution')" [description]="i18n.t('settings.videoResolutionDesc')" icon="crop">
          <button type="button" class="value" (click)="cycleResolution()">
            {{ resolutionLabel() }}
          </button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.preserveOriginal')" [description]="i18n.t('settings.preserveOriginalDesc')" icon="shield">
          <hds-toggle
            [checked]="prefs.current.preserveOriginal"
            [label]="i18n.t('settings.preserveOriginal')"
            (checkedChange)="set('preserveOriginal', $event)"
          />
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.duplicates')" [description]="i18n.t('settings.duplicatesDesc')" icon="duplicates">
          <button type="button" class="value" (click)="cycleDuplicates()">
            {{ duplicateLabel() }}
          </button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('settings.exportLocation')" [description]="i18n.t('settings.exportLocationValue')" icon="storage" />
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('settings.notifications') }}</h2>

        <hds-setting-row [title]="i18n.t('settings.notifications')" [description]="i18n.t('settings.notificationsDesc')" icon="download">
          <hds-toggle
            [checked]="prefs.current.notifications"
            [label]="i18n.t('settings.notifications')"
            (checkedChange)="setNotifications($event)"
          />
        </hds-setting-row>

        @if (prefs.current.notifications) {
          <hds-setting-row [title]="i18n.t('settings.notifyDownloads')">
            <hds-toggle
              [checked]="prefs.current.notificationDownloads"
              [label]="i18n.t('settings.notifyDownloads')"
              (checkedChange)="set('notificationDownloads', $event)"
            />
          </hds-setting-row>
          <hds-setting-row [title]="i18n.t('settings.notifyExports')">
            <hds-toggle
              [checked]="prefs.current.notificationExports"
              [label]="i18n.t('settings.notifyExports')"
              (checkedChange)="set('notificationExports', $event)"
            />
          </hds-setting-row>
        }

        @if (notifyNote(); as note) {
          <p class="note">{{ note }}</p>
        }
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('settings.privacy') }}</h2>

        <hds-setting-row [title]="i18n.t('settings.appLock')" [description]="i18n.t('settings.appLockDesc')" icon="lock">
          <hds-toggle
            [checked]="prefs.current.appLock"
            [label]="i18n.t('settings.appLock')"
            [disabled]="!lock.available() && prefs.current.appLock"
            (checkedChange)="setAppLock($event)"
          />
        </hds-setting-row>

        @if (lockNote(); as note) {
          <p class="note">{{ note }}</p>
        }

        <hds-setting-row [title]="i18n.t('settings.trashRetention')" [description]="i18n.t('settings.trashRetentionDesc')" icon="trash">
          <button type="button" class="value" (click)="cycleRetention()">
            {{ i18n.t('settings.days', { count: prefs.current.trashRetention }) }}
          </button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('storage.title')" [description]="i18n.t('storage.subtitle')" icon="storage">
          <button type="button" class="value" (click)="go('storage')">{{ i18n.t('common.more') }}</button>
        </hds-setting-row>

        <hds-setting-row [title]="i18n.t('privacy.title')" [description]="i18n.t('privacy.subtitle')" icon="shield">
          <button type="button" class="value" (click)="go('privacy')">{{ i18n.t('common.more') }}</button>
        </hds-setting-row>
      </section>

      <section class="card">
        <h2 class="card__title">{{ i18n.t('about.title') }}</h2>
        <hds-setting-row [title]="i18n.t('settings.resetPreferences')" [description]="i18n.t('settings.resetPreferencesDesc')" icon="refresh">
          <button type="button" class="value value--danger" (click)="resetOpen.set(true)">
            {{ i18n.t('common.reset') }}
          </button>
        </hds-setting-row>
        <hds-setting-row [title]="i18n.t('help.title')" [description]="i18n.t('help.subtitle')" icon="info">
          <button type="button" class="value" (click)="go('help')">{{ i18n.t('common.more') }}</button>
        </hds-setting-row>
        <hds-setting-row [title]="i18n.t('about.title')" [description]="i18n.t('about.subtitle')" icon="info">
          <button type="button" class="value" (click)="go('about')">{{ i18n.t('common.more') }}</button>
        </hds-setting-row>
      </section>

      <hds-dialog
        [(open)]="resetOpen"
        [title]="i18n.t('settings.resetTitle')"
        [message]="i18n.t('settings.resetBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.reset')"
        (confirm)="reset()"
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
      .value { border: 0; background: var(--c-primary-soft); color: var(--c-on-primary-soft); font: inherit; font-weight: var(--fw-semibold); padding: var(--sp-1) var(--sp-3); border-radius: var(--r-pill); min-height: 40px; }
      .value--danger { background: transparent; color: var(--c-text-strong); text-decoration: underline; }
      .note { font-size: var(--fs-xs); color: var(--c-text-tertiary); margin: 0; }
    `,
  ],
})
export class PreferencesPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly prefs = inject(PreferencesService);
  protected readonly lock = inject(AppLockService);
  protected readonly notify = inject(NotificationsService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly resetOpen = signal(false);
  protected readonly lockNote = signal<string | null>(null);
  protected readonly notifyNote = signal<string | null>(null);

  constructor() {
    void this.lock.probe();
    void this.notify.refresh();
  }

  protected set(
    key:
      | 'autoRefresh'
      | 'confirmDelete'
      | 'preserveOriginal'
      | 'notifications'
      | 'notificationDownloads'
      | 'notificationExports',
    value: boolean,
  ): void {
    this.prefs.update({ [key]: value });
    if (key === 'notifications') void this.syncNotifications(value);
  }

  protected videoQualityLabel(): string {
    return this.i18n.t(`settings.videoQuality.${this.prefs.current.videoQuality}` as TranslationKey);
  }

  protected resolutionLabel(): string {
    return this.i18n.t(`settings.videoResolution.${this.prefs.current.videoResolution}` as TranslationKey);
  }

  protected duplicateLabel(): string {
    return this.i18n.t(`settings.duplicates.${this.prefs.current.duplicatePolicy}` as TranslationKey);
  }

  protected cycleView(): void {
    this.prefs.update({ defaultView: this.prefs.current.defaultView === 'grid' ? 'list' : 'grid' });
  }

  protected cycleImageQuality(): void {
    const index = IMAGE_STEPS.indexOf(this.prefs.current.imageQuality);
    this.prefs.update({ imageQuality: IMAGE_STEPS[(index + 1) % IMAGE_STEPS.length] });
  }

  protected cycleVideoQuality(): void {
    const order = ['original', 'high', 'medium'] as const;
    const index = order.indexOf(this.prefs.current.videoQuality);
    this.prefs.update({ videoQuality: order[(index + 1) % order.length] });
  }

  protected cycleResolution(): void {
    const order = ['original', '1080', '720', '480'] as const;
    const index = order.indexOf(this.prefs.current.videoResolution);
    this.prefs.update({ videoResolution: order[(index + 1) % order.length] });
  }

  protected cycleDuplicates(): void {
    const order = ['ask', 'skip', 'keep'] as const;
    const index = order.indexOf(this.prefs.current.duplicatePolicy);
    this.prefs.update({ duplicatePolicy: order[(index + 1) % order.length] });
  }

  protected cycleRetention(): void {
    const index = RETENTIONS.indexOf(this.prefs.current.trashRetention);
    this.prefs.update({ trashRetention: RETENTIONS[(index + 1) % RETENTIONS.length] });
  }

  protected async setNotifications(enabled: boolean): Promise<void> {
    this.prefs.update({ notifications: enabled });
    await this.syncNotifications(enabled);
  }

  private async syncNotifications(enabled: boolean): Promise<void> {
    if (!enabled) {
      await this.notify.syncPreference();
      this.notifyNote.set(null);
      return;
    }
    if (!this.notify.supported()) {
      this.notifyNote.set(this.i18n.t('notify.unsupported'));
      return;
    }
    const state = await this.notify.requestPermission();
    this.notifyNote.set(
      state.granted ? this.i18n.t('notify.granted') : this.i18n.t('notify.permissionDenied'),
    );
  }

  protected async setAppLock(enabled: boolean): Promise<void> {
    if (!enabled) {
      this.lock.disable();
      this.lockNote.set(null);
      return;
    }
    const ok = await this.lock.enable();
    this.lockNote.set(ok ? null : this.i18n.t('settings.appLockUnavailable'));
    if (!ok) this.prefs.update({ appLock: false });
  }

  protected reset(): void {
    this.prefs.reset();
    this.resetOpen.set(false);
    this.toast.show('settings.resetDone');
  }

  protected go(route: 'storage' | 'privacy' | 'help' | 'about'): void {
    void this.router.navigate(['/settings', route]);
  }

  protected back(): void {
    void this.router.navigate(['/settings']);
  }
}
