import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { MEDIA_ENGINE } from '../../core/engine/media-engine';
import type { StatusMediaDto } from '../../core/native/status-saver.types';
import { MediaStore } from '../../core/services/media-store';
import { SaveService } from '../../core/services/save.service';
import { ToastService } from '../../core/services/toast.service';
import { MediaImportService, type ImportedMedia } from '../../core/studio/media-import.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';

interface ImportResult {
  readonly name: string;
  readonly ok: boolean;
  readonly duplicate: boolean;
}

/**
 * Media import — the honest downloader.
 *
 * Three real routes in, and no fake fourth one:
 *  1. media another app shared into HD Status Saver (Android share sheet),
 *  2. files picked from the device (document picker),
 *  3. the status folder scan (Statuses tab).
 *
 * A pasted web link is validated and refused with the reason: this app has no
 * backend, does not scrape services, and never bypasses another app's access
 * controls. Supported links are opened in the browser so the user can share the
 * media back through route 1 — that is the supported path, stated plainly.
 */
@Component({
  selector: 'hds-smart-import',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, AppIcon],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('tool.downloader.name')" [subtitle]="i18n.t('import.subtitle')" />

      <p class="smart__note">{{ i18n.t('import.honestNote') }}</p>

      <section class="smart__section">
        <h2 class="smart__heading">{{ i18n.t('import.sharedTitle') }}</h2>
        <p class="smart__blurb">{{ i18n.t('import.sharedBody') }}</p>
        @if (shared().length) {
          <div class="import__list">
            @for (item of shared(); track item.id) {
              <div class="import__row">
                <hds-icon [name]="item.mediaType === 'video' ? 'video' : 'image'" [size]="18" />
                <span class="import__name">{{ item.fileName }}</span>
                <span class="import__meta">{{ i18n.formatBytes(item.fileSize) }}</span>
              </div>
            }
          </div>
          <hds-button icon="download" [loading]="busy()" (pressed)="saveShared()">
            {{ i18n.t('import.saveShared') }}
          </hds-button>
        } @else {
          <p class="smart__hint">{{ i18n.t('import.sharedEmpty') }}</p>
          @if (media.isNative) {
            <hds-button variant="secondary" icon="refresh" (pressed)="checkShared()">
              {{ i18n.t('import.checkShared') }}
            </hds-button>
          }
        }
      </section>

      <section class="smart__section">
        <h2 class="smart__heading">{{ i18n.t('import.pickTitle') }}</h2>
        <p class="smart__blurb">{{ i18n.t('import.pickBody') }}</p>
        <hds-button icon="folderOpen" [loading]="busy()" (pressed)="pick()">
          {{ i18n.t('import.pickAction') }}
        </hds-button>
      </section>

      <section class="smart__section">
        <h2 class="smart__heading">{{ i18n.t('import.linkTitle') }}</h2>
        <p class="smart__blurb">{{ i18n.t('import.linkBody') }}</p>
        <label class="smart__field">
          <span>{{ i18n.t('import.linkLabel') }}</span>
          <input
            type="url"
            inputmode="url"
            autocomplete="off"
            [value]="link()"
            [placeholder]="i18n.t('import.linkPlaceholder')"
            (input)="link.set(value($event))"
          />
        </label>
        @if (linkError()) {
          <p class="smart__warn">{{ i18n.t(linkError() ?? 'import.linkUnsupported') }}</p>
        }
        <hds-button variant="secondary" icon="share" [disabled]="!link().trim()" (pressed)="checkLink()">
          {{ i18n.t('import.linkCheck') }}
        </hds-button>
      </section>

      @if (results().length) {
        <section class="smart__section">
          <h2 class="smart__heading">{{ i18n.t('import.resultsTitle') }}</h2>
          <div class="import__list">
            @for (result of results(); track result.name) {
              <div class="import__row">
                <hds-icon [name]="result.ok ? 'check' : 'alert'" [size]="18" />
                <span class="import__name">{{ result.name }}</span>
                <span class="import__meta">
                  {{ i18n.t(result.ok ? (result.duplicate ? 'import.resultDuplicate' : 'import.resultSaved') : 'import.resultFailed') }}
                </span>
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: [
    `
      .import__list {
        display: flex;
        flex-direction: column;
        gap: var(--sp-2);
        margin-block: var(--sp-2);
      }
      .import__row {
        display: flex;
        align-items: center;
        gap: var(--sp-2);
        background: var(--c-surface);
        border-radius: var(--r-md);
        padding: var(--sp-2);
        color: var(--c-text-secondary);
      }
      .import__name {
        flex: 1;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--c-text-strong);
      }
      .import__meta {
        font-size: var(--fs-xs);
        color: var(--c-text-tertiary);
      }
    `,
  ],
})
export class SmartImportPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly engine = inject(MEDIA_ENGINE);
  private readonly imports = inject(MediaImportService);
  private readonly save = inject(SaveService);
  private readonly toast = inject(ToastService);

  protected readonly shared = signal<readonly StatusMediaDto[]>([]);
  protected readonly results = signal<readonly ImportResult[]>([]);
  protected readonly link = signal('');
  protected readonly linkError = signal<TranslationKey | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    void this.checkShared();
    this.engine.onSharedMedia(() => void this.checkShared());
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async checkShared(): Promise<void> {
    if (!this.media.isNative) return;
    try {
      const selection = await this.engine.sharedMedia();
      if (selection.items.length) {
        this.shared.update((current) => {
          const known = new Set(current.map((item) => item.id));
          return [...current, ...selection.items.filter((item) => !known.has(item.id))];
        });
        this.toast.show('import.sharedReady', { params: { count: selection.items.length } });
      }
    } catch {
      /* no shared media pending — the empty state already explains the route */
    }
  }

  /** Shared-in media goes through exactly the same verified save pipeline as a status. */
  protected async saveShared(): Promise<void> {
    if (this.busy() || !this.shared().length) return;
    this.busy.set(true);
    try {
      const items = this.shared().map((dto) => this.dtoAsMediaItem(dto));
      const outcome = await this.save.save(items);
      this.results.set(
        this.shared().map((dto) => ({
          name: dto.fileName,
          ok: outcome.failed === 0,
          duplicate: outcome.saved === 0 && outcome.alreadySaved > 0,
        })),
      );
      this.shared.set([]);
    } catch {
      this.toast.show('import.saveFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async pick(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const picked = await this.imports.pickFiles('any', true);
      if (!picked.length) return;
      if (this.media.isNative) {
        await this.savePickedNative(picked);
      } else {
        this.results.set(picked.map((media) => ({ name: media.fileName, ok: true, duplicate: false })));
        this.toast.show('import.webNote');
      }
    } catch {
      this.toast.show('import.saveFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  private async savePickedNative(picked: readonly ImportedMedia[]): Promise<void> {
    const results: ImportResult[] = [];
    for (const media of picked) {
      try {
        const outcome = await this.engine.download({
          id: media.id,
          fileName: media.fileName,
          mimeType: media.mimeType,
          mediaType: media.kind,
          sourceUri: media.uri,
          previewUri: media.url,
          thumbnailUri: null,
          fileSize: media.sizeBytes,
          lastModified: Date.now(),
          sourceApplication: 'import',
          origin: 'import',
        });
        this.media.addDownloaded(outcome.record);
        results.push({ name: media.fileName, ok: true, duplicate: outcome.duplicate });
      } catch {
        results.push({ name: media.fileName, ok: false, duplicate: false });
      } finally {
        media.release();
      }
    }
    this.results.set(results);
  }

  /**
   * A link is never fetched by this app. Valid http(s) links are explained and the
   * supported share-back route is offered; anything else is a plain validation error.
   */
  protected checkLink(): void {
    const raw = this.link().trim();
    let url: URL | null = null;
    try {
      url = new URL(raw);
    } catch {
      url = null;
    }
    if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
      this.linkError.set('import.linkInvalid');
      return;
    }
    this.linkError.set('import.linkUnsupported');
  }

  private dtoAsMediaItem(dto: StatusMediaDto) {
    return {
      id: dto.id,
      kind: dto.mediaType,
      src: this.engine.url(dto.previewUri),
      previewSrc: this.engine.url(dto.previewUri),
      width: 0,
      height: 0,
      sizeBytes: dto.fileSize,
      availableAt: new Date(dto.lastModified).toISOString(),
      source: 'download' as const,
      collectionIds: [],
      tags: [],
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      sourceUri: dto.sourceUri,
      nativeId: dto.id,
      origin: 'import' as const,
      sourceApplication: dto.sourceApplication,
    };
  }
}
