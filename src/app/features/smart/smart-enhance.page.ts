import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';

import { ToastService } from '../../core/services/toast.service';
import { creationFileName } from '../../core/models/creation.model';
import type { ImportedMedia } from '../../core/studio/media-import.service';
import { StudioExportService } from '../../core/studio/studio-export.service';
import {
  NEUTRAL_ENHANCE,
  analyseImage,
  applyEnhance,
  autoSettings,
  hasEnhancement,
  type EnhanceSettings,
  type ImageStats,
  type RgbaImage,
} from '../../core/smart/enhance';
import { SmartMediaService } from '../../core/smart/smart-media.service';
import { formatBytes } from '../../core/smart/media-facts';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Slider } from '../../shared/ui/slider/slider';
import { SmartSourcePicker } from './smart-source-picker';

interface Control {
  readonly key: keyof EnhanceSettings;
  readonly labelKey: TranslationKey;
  readonly min: number;
  readonly max: number;
}

const CONTROLS: readonly Control[] = [
  { key: 'brightness', labelKey: 'smart.enhance.brightness', min: -100, max: 100 },
  { key: 'contrast', labelKey: 'smart.enhance.contrast', min: -100, max: 100 },
  { key: 'saturation', labelKey: 'smart.enhance.saturation', min: -100, max: 100 },
  { key: 'exposure', labelKey: 'smart.enhance.exposure', min: -100, max: 100 },
  { key: 'sharpen', labelKey: 'smart.enhance.sharpen', min: 0, max: 100 },
  { key: 'denoise', labelKey: 'smart.enhance.denoise', min: 0, max: 100 },
];

/**
 * Smart enhancement.
 *
 * Auto settings are measured from the histogram, then the user owns the sliders. This is
 * classical tone/colour work: it cannot add detail that was never captured, and the page says
 * so under the controls.
 */
@Component({
  selector: 'hds-smart-enhance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, AppIcon, Slider, SmartSourcePicker],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.enhance.title')" [subtitle]="i18n.t('smart.enhance.desc')" />

      @if (!source()) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="enhance" [size]="26" /></span>
          <h2>{{ i18n.t('smart.enhance.emptyTitle') }}</h2>
          <p>{{ i18n.t('smart.enhance.emptyBody') }}</p>
          <hds-button icon="folderOpen" (pressed)="pickerOpen.set(true)">{{ i18n.t('smart.source.pick') }}</hds-button>
        </div>
      } @else {
        <div class="smart__preview">
          <img [src]="showOriginal() ? (source()?.url ?? '') : (preview() ?? source()?.url ?? '')" alt="" />
          @if (busy()) {
            <span class="smart__busy">{{ i18n.t('smart.working') }}</span>
          }
          <button type="button" class="smart__compare" (click)="showOriginal.set(!showOriginal())">
            {{ i18n.t(showOriginal() ? 'smart.showResult' : 'smart.showOriginal') }}
          </button>
        </div>

        <div class="smart__meta">
          <span>{{ facts() }}</span>
          <button type="button" class="smart__link" (click)="pickerOpen.set(true)">
            {{ i18n.t('smart.changeMedia') }}
          </button>
        </div>

        <div class="studio__chips">
          <hds-button icon="sparkles" [loading]="busy()" (pressed)="auto()">{{ i18n.t('smart.enhance.auto') }}</hds-button>
          <hds-button variant="ghost" icon="rotateCcw" (pressed)="reset()">{{ i18n.t('common.reset') }}</hds-button>
        </div>

        @for (control of controls; track control.key) {
          <hds-slider
            [label]="i18n.t(control.labelKey)"
            [value]="valueOf(control.key)"
            [min]="control.min"
            [max]="control.max"
            [resettable]="true"
            [resetTo]="0"
            (valueChange)="update(control.key, $event)"
          />
        }

        <p class="smart__note">{{ i18n.t('smart.enhance.limitNote') }}</p>

        <div class="smart__actions">
          <hds-button icon="save" [block]="true" [disabled]="busy()" [loading]="exporting()" (pressed)="exportPng()">
            {{ i18n.t('smart.exportPng') }}
          </hds-button>
        </div>
      }
    </div>

    <hds-smart-source [(open)]="pickerOpen" kind="image" (picked)="adopt($event)" />
  `,
})
export class SmartEnhancePage implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  private readonly imports = inject(SmartMediaService);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);

  protected readonly controls = CONTROLS;
  protected readonly pickerOpen = signal(false);
  protected readonly busy = signal(false);
  protected readonly exporting = signal(false);
  protected readonly showOriginal = signal(false);
  protected readonly source = signal<ImportedMedia | null>(null);
  protected readonly preview = signal<string | null>(null);
  protected readonly settings = signal<EnhanceSettings>(NEUTRAL_ENHANCE);
  protected readonly stats = signal<ImageStats | null>(null);

  private working: RgbaImage | null = null;
  private pending = 0;

  protected readonly facts = computed(() => {
    const media = this.source();
    if (!media) return '';
    const scale = this.stats() ? this.i18n.t('smart.enhance.previewNote') : '';
    return `${media.width} × ${media.height} · ${formatBytes(media.sizeBytes)}${scale ? ' · ' + scale : ''}`;
  });

  async adopt(media: ImportedMedia): Promise<void> {
    this.source.set(media);
    this.showOriginal.set(false);
    this.settings.set(NEUTRAL_ENHANCE);
    this.preview.set(null);
    this.busy.set(true);
    try {
      const { image } = await this.imports.loadPixels(media, 1440);
      this.working = image;
      const stats = analyseImage(image);
      this.stats.set(stats);
      this.render();
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected valueOf(key: keyof EnhanceSettings): number {
    const value = this.settings()[key];
    return typeof value === 'number' ? value : 0;
  }

  protected update(key: keyof EnhanceSettings, value: number): void {
    this.settings.update((current) => ({ ...current, [key]: value }));
    this.scheduleRender();
  }

  protected auto(): void {
    const stats = this.stats();
    if (!stats) return;
    this.settings.set(autoSettings(stats));
    this.render();
  }

  protected reset(): void {
    this.settings.set(NEUTRAL_ENHANCE);
    this.render();
  }

  protected async exportPng(): Promise<void> {
    const media = this.source();
    if (!media || this.exporting()) return;
    this.exporting.set(true);
    try {
      const full = await this.imports.loadFullPixels(media);
      const result = applyEnhance(full, this.settings(), analyseImage(full));
      const blob = await this.imports.toBlob(result, 'image/jpeg', 0.94);
      const record = await this.exporter.export({
        category: 'edited-photo',
        tool: 'smart-enhance',
        fileName: creationFileName('PHOTO', 'jpg'),
        mimeType: 'image/jpeg',
        kind: 'image',
        width: full.width,
        height: full.height,
        blob,
      });
      if (record) this.toast.show('toast.exported', { tone: 'success' });
    } catch {
      this.toast.show('error.exportFailed', { tone: 'error' });
    } finally {
      this.exporting.set(false);
    }
  }

  /** Debounced repaint: sliders emit per frame and a full pass is not free. */
  private scheduleRender(): void {
    const token = ++this.pending;
    setTimeout(() => {
      if (token === this.pending) this.render();
    }, 90);
  }

  private render(): void {
    const image = this.working;
    if (!image) return;
    if (!hasEnhancement(this.settings())) {
      this.preview.set(null);
      return;
    }
    const result = applyEnhance(image, this.settings(), this.stats() ?? undefined);
    const canvas = this.imports.toCanvas(result);
    this.preview.set(canvas.toDataURL('image/jpeg', 0.86));
  }

  ngOnDestroy(): void {
    this.preview.set(null);
    this.working = null;
  }
}
