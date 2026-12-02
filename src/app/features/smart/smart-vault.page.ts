import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import type { VaultItemDto, VaultStateDto } from '../../core/native/status-saver.types';
import { LOCKED_VAULT } from '../../core/native/status-saver.types';
import { MediaStore } from '../../core/services/media-store';
import { ToastService } from '../../core/services/toast.service';
import { MediaImportService } from '../../core/studio/media-import.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SearchField } from '../../shared/ui/search-field/search-field';

/**
 * Private Vault.
 *
 * The guarantee lives in Android: AES-256-GCM with a Keystore key, a PBKDF2 PIN
 * verifier, and an encrypted index. This screen only collects the PIN and shows
 * decrypted previews while unlocked; locking (here, on background, or on destroy)
 * wipes the previews. The browser build cannot make that guarantee, so it says so.
 */
@Component({
  selector: 'hds-smart-vault',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, AppIcon, SearchField, Dialog],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('tool.vault.name')" [subtitle]="i18n.t('vault.subtitle')" />

      @if (!media.isNative) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="lock" [size]="26" /></span>
          <h2>{{ i18n.t('vault.androidOnlyTitle') }}</h2>
          <p>{{ i18n.t('vault.androidOnlyBody') }}</p>
        </div>
      } @else if (!state().configured) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="lock" [size]="26" /></span>
          <h2>{{ i18n.t('vault.setupTitle') }}</h2>
          <p>{{ i18n.t('vault.setupBody') }}</p>
        </div>
        <label class="smart__field">
          <span>{{ i18n.t('vault.pinLabel') }}</span>
          <input
            type="password"
            inputmode="numeric"
            autocomplete="new-password"
            maxlength="12"
            [value]="pin()"
            (input)="pin.set(value($event))"
          />
        </label>
        <label class="smart__field">
          <span>{{ i18n.t('vault.pinConfirmLabel') }}</span>
          <input
            type="password"
            inputmode="numeric"
            autocomplete="new-password"
            maxlength="12"
            [value]="pinConfirm()"
            (input)="pinConfirm.set(value($event))"
          />
        </label>
        @if (error()) {
          <p class="smart__warn">{{ i18n.t(error() ?? 'vault.wrongPin') }}</p>
        }
        <hds-button icon="lock" [loading]="busy()" [disabled]="!pinValid()" (pressed)="setup()">
          {{ i18n.t('vault.setupAction') }}
        </hds-button>
        <p class="smart__hint">{{ i18n.t('vault.noRecovery') }}</p>
      } @else if (!state().unlocked) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="lock" [size]="26" /></span>
          <h2>{{ i18n.t('vault.lockedTitle') }}</h2>
          <p>{{ i18n.t('vault.lockedBody') }}</p>
        </div>
        <label class="smart__field">
          <span>{{ i18n.t('vault.pinLabel') }}</span>
          <input
            type="password"
            inputmode="numeric"
            autocomplete="current-password"
            maxlength="12"
            [value]="pin()"
            (input)="pin.set(value($event))"
            (keyup.enter)="unlock()"
          />
        </label>
        @if (error()) {
          <p class="smart__warn">{{ i18n.t(error() ?? 'vault.wrongPin') }}</p>
        }
        <div class="smart__actions">
          <hds-button icon="lock" [loading]="busy()" [disabled]="pin().length < 4" (pressed)="unlock()">
            {{ i18n.t('vault.unlockAction') }}
          </hds-button>
          @if (state().biometricAvailable) {
            <hds-button variant="secondary" icon="shield" (pressed)="unlockBiometric()">
              {{ i18n.t('vault.biometricAction') }}
            </hds-button>
          }
          <hds-button variant="ghost" (pressed)="resetOpen.set(true)">
            {{ i18n.t('vault.resetAction') }}
          </hds-button>
        </div>
        <p class="smart__hint">{{ i18n.t('vault.noRecovery') }}</p>
      } @else {
        <p class="smart__note">
          {{ i18n.t('vault.summary', { count: state().itemCount, size: i18n.formatBytes(state().totalBytes) }) }}
        </p>

        <hds-search-field
          [value]="query()"
          (valueChange)="setQuery($event)"
          [placeholder]="i18n.t('vault.searchPlaceholder')"
          [clearLabel]="i18n.t('common.clear')"
        />

        <div class="smart__actions">
          <hds-button icon="folderOpen" [loading]="busy()" (pressed)="addFromPicker()">
            {{ i18n.t('vault.addAction') }}
          </hds-button>
          <hds-button variant="secondary" icon="lock" (pressed)="lock()">
            {{ i18n.t('vault.lockAction') }}
          </hds-button>
        </div>

        @if (libraryItems().length) {
          <h3 class="smart__heading">{{ i18n.t('vault.addFromLibrary') }}</h3>
          <div class="vault__list">
            @for (item of libraryItems(); track item.id) {
              <div class="vault__row">
                <span class="vault__thumb">
                  @if (item.src) {
                    <img [src]="item.src" alt="" loading="lazy" />
                  } @else {
                    <hds-icon [name]="item.kind === 'video' ? 'video' : 'image'" [size]="18" />
                  }
                </span>
                <span class="vault__body">
                  <span class="vault__name">{{ item.fileName ?? item.id }}</span>
                  <span class="vault__meta">{{ i18n.formatBytes(item.sizeBytes) }}</span>
                </span>
                <hds-button size="sm" variant="secondary" [disabled]="busy()" (pressed)="addLibraryItem(item)">
                  {{ i18n.t('vault.addAction') }}
                </hds-button>
              </div>
            }
          </div>
        }

        <h3 class="smart__heading">{{ i18n.t('vault.changePin') }}</h3>
        <label class="smart__field">
          <span>{{ i18n.t('vault.currentPin') }}</span>
          <input
            type="password"
            inputmode="numeric"
            autocomplete="current-password"
            maxlength="12"
            [value]="currentPin()"
            (input)="currentPin.set(value($event))"
          />
        </label>
        <label class="smart__field">
          <span>{{ i18n.t('vault.newPin') }}</span>
          <input
            type="password"
            inputmode="numeric"
            autocomplete="new-password"
            maxlength="12"
            [value]="newPin()"
            (input)="newPin.set(value($event))"
          />
        </label>
        @if (error()) {
          <p class="smart__warn">{{ i18n.t(error() ?? 'vault.wrongPin') }}</p>
        }
        <hds-button
          variant="secondary"
          icon="lock"
          [loading]="busy()"
          [disabled]="currentPin().length < 4 || newPin().length < 4"
          (pressed)="changePin()"
        >
          {{ i18n.t('vault.changePin') }}
        </hds-button>

        <h3 class="smart__heading">{{ i18n.t('vault.itemsTitle') }}</h3>
        @if (items().length) {
          <div class="vault__list">
            @for (item of items(); track item.id) {
              <div class="vault__row">
                <button type="button" class="vault__thumb vault__thumbBtn" (click)="preview(item)">
                  @if (previews()[item.id]) {
                    <img [src]="previews()[item.id]" alt="" loading="lazy" />
                  } @else {
                    <hds-icon [name]="item.mediaType === 'video' ? 'video' : 'image'" [size]="18" />
                  }
                </button>
                <span class="vault__body">
                  <span class="vault__name">{{ item.fileName }}</span>
                  <span class="vault__meta">
                    {{ i18n.formatBytes(item.sizeBytes) }} · {{ dateLabel(item) }}
                  </span>
                </span>
                <hds-button size="sm" variant="ghost" [disabled]="busy()" (pressed)="restore(item)">
                  {{ i18n.t('common.restore') }}
                </hds-button>
                <hds-button size="sm" variant="ghost" [disabled]="busy()" (pressed)="askRemove(item)">
                  {{ i18n.t('common.delete') }}
                </hds-button>
              </div>
              @if (activePreview() === item.id && previews()[item.id]) {
                <div class="vault__preview">
                  @if (item.mediaType === 'video') {
                    <video [src]="previews()[item.id]" controls playsinline></video>
                  } @else {
                    <img [src]="previews()[item.id]" alt="" />
                  }
                </div>
              }
            }
          </div>
        } @else {
          <div class="smart__empty">
            <span class="smart__emptyIcon"><hds-icon name="lock" [size]="26" /></span>
            <h2>{{ i18n.t('vault.emptyTitle') }}</h2>
            <p>{{ i18n.t('vault.emptyBody') }}</p>
          </div>
        }

        <div class="smart__actions">
          <hds-button variant="ghost" (pressed)="resetOpen.set(true)">
            {{ i18n.t('vault.resetAction') }}
          </hds-button>
        </div>
      }

      <hds-dialog
        [(open)]="resetOpen"
        tone="danger"
        [title]="i18n.t('vault.resetTitle')"
        [message]="i18n.t('vault.resetBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('vault.resetAction')"
        (confirm)="reset()"
      />
      <hds-dialog
        [(open)]="removeOpen"
        tone="danger"
        [title]="i18n.t('vault.removeTitle')"
        [message]="i18n.t('vault.removeBody')"
        [cancelLabel]="i18n.t('common.cancel')"
        [confirmLabel]="i18n.t('common.delete')"
        (confirm)="removeConfirmed()"
      />
    </div>
  `,
  styles: [
    `
      .vault__list {
        display: flex;
        flex-direction: column;
        gap: var(--sp-2);
      }
      .vault__row {
        display: flex;
        align-items: center;
        gap: var(--sp-2);
        background: var(--c-surface);
        border-radius: var(--r-md);
        padding: var(--sp-2);
      }
      .vault__thumb {
        inline-size: 3rem;
        block-size: 3rem;
        border-radius: var(--r-sm);
        overflow: hidden;
        display: grid;
        place-items: center;
        background: var(--c-surface-muted);
        color: var(--c-text-secondary);
        flex: none;
      }
      .vault__thumb img {
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
      }
      .vault__thumbBtn {
        border: 0;
        cursor: pointer;
        padding: 0;
        font: inherit;
      }
      .vault__body {
        flex: 1;
        min-inline-size: 0;
        display: flex;
        flex-direction: column;
      }
      .vault__name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--c-text-strong);
      }
      .vault__meta {
        font-size: var(--fs-xs);
        color: var(--c-text-tertiary);
      }
      .vault__preview {
        border-radius: var(--r-md);
        overflow: hidden;
        background: var(--c-media-bg);
      }
      .vault__preview img,
      .vault__preview video {
        inline-size: 100%;
        max-block-size: 60vh;
        object-fit: contain;
        display: block;
      }
    `,
  ],
})
export class SmartVaultPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly imports = inject(MediaImportService);
  private readonly toast = inject(ToastService);

  protected readonly state = signal<VaultStateDto>(LOCKED_VAULT);
  protected readonly items = signal<readonly VaultItemDto[]>([]);
  protected readonly previews = signal<Readonly<Record<string, string>>>({});
  protected readonly activePreview = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly pin = signal('');
  protected readonly currentPin = signal('');
  protected readonly newPin = signal('');
  protected readonly pinConfirm = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<TranslationKey | null>(null);
  protected readonly resetOpen = signal(false);
  protected readonly removeOpen = signal(false);
  private readonly pendingRemove = signal<VaultItemDto | null>(null);

  protected readonly libraryItems = computed(() => this.media.libraryItems().slice(0, 30));
  protected readonly pinValid = computed(
    () => this.pin().length >= 4 && this.pin() === this.pinConfirm(),
  );

  constructor() {
    void this.refreshState();
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 12);
  }

  protected dateLabel(item: VaultItemDto): string {
    return this.i18n.formatDate(new Date(item.createdAt));
  }

  private async refreshState(): Promise<void> {
    try {
      this.state.set(await this.engine.vaultState());
      if (this.state().unlocked) await this.refreshItems();
    } catch {
      this.state.set(LOCKED_VAULT);
    }
  }

  private async refreshItems(): Promise<void> {
    this.items.set(await this.engine.vaultList(this.query()));
  }

  protected async setup(): Promise<void> {
    if (this.busy() || !this.pinValid()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.state.set(await this.engine.vaultSetup(this.pin()));
      this.pin.set('');
      this.pinConfirm.set('');
      this.toast.show('vault.setupDone');
      await this.refreshItems();
    } catch {
      this.error.set('vault.wrongPin');
    } finally {
      this.busy.set(false);
    }
  }

  protected async unlock(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.state.set(await this.engine.vaultUnlock(this.pin()));
      this.pin.set('');
      await this.refreshItems();
    } catch {
      this.error.set('vault.wrongPin');
    } finally {
      this.busy.set(false);
    }
  }

  protected async unlockBiometric(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const ok = await this.engine.vaultUnlockBiometric();
      if (ok) {
        await this.refreshState();
      } else {
        this.error.set('vault.biometricFailed');
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async lock(): Promise<void> {
    this.state.set(await this.engine.vaultLock());
    this.items.set([]);
    this.previews.set({});
    this.activePreview.set(null);
  }

  /** Change the PIN. The native side re-keys the verifier; the data key never changes. */
  protected async changePin(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const next = await this.engine.vaultChangePin(this.currentPin(), this.newPin());
      this.state.set(next);
      this.currentPin.set('');
      this.newPin.set('');
      this.toast.show('vault.pinChanged');
    } catch {
      this.error.set('vault.wrongPin');
    } finally {
      this.busy.set(false);
    }
  }

  protected async reset(): Promise<void> {
    this.resetOpen.set(false);
    this.state.set(await this.engine.vaultReset());
    this.items.set([]);
    this.previews.set({});
    this.toast.show('vault.resetDone');
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    void this.refreshItems();
  }

  protected async addFromPicker(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const picked = await this.imports.pickFiles('any', true);
      for (const media of picked) {
        await this.engine.vaultAdd({ uri: media.uri });
        media.release();
      }
      if (picked.length) this.toast.show('vault.added');
      await this.refreshState();
    } catch {
      this.toast.show('vault.addFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async addLibraryItem(item: { id: string; downloadRecordId?: string }): Promise<void> {
    if (this.busy() || !item.downloadRecordId) return;
    this.busy.set(true);
    try {
      await this.engine.vaultAdd({ downloadId: item.downloadRecordId });
      this.toast.show('vault.added');
      await this.refreshState();
    } catch {
      this.toast.show('vault.addFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async preview(item: VaultItemDto): Promise<void> {
    if (this.activePreview() === item.id) {
      this.activePreview.set(null);
      return;
    }
    try {
      const url = await this.engine.vaultPreview(item.id);
      this.previews.update((current) => ({ ...current, [item.id]: url }));
      this.activePreview.set(item.id);
    } catch {
      this.toast.show('vault.previewFailed', { tone: 'error' });
    }
  }

  protected async restore(item: VaultItemDto): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const record = await this.engine.vaultRestore(item.id);
      this.media.addDownloaded(record);
      this.toast.show('vault.restored');
      await this.refreshState();
    } catch {
      this.toast.show('vault.restoreFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected askRemove(item: VaultItemDto): void {
    this.pendingRemove.set(item);
    this.removeOpen.set(true);
  }

  protected async removeConfirmed(): Promise<void> {
    const item = this.pendingRemove();
    this.removeOpen.set(false);
    if (!item) return;
    this.state.set(await this.engine.vaultRemove(item.id));
    this.toast.show('vault.removed');
    await this.refreshItems();
  }
}
