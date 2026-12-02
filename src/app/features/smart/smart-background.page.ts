import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { creationFileName } from '../../core/models/creation.model';
import { ToastService } from '../../core/services/toast.service';
import type { ImportedMedia } from '../../core/studio/media-import.service';
import { StudioExportService } from '../../core/studio/studio-export.service';
import { COLOR_SWATCHES } from '../../core/studio/scene.model';
import {
  DEFAULT_MATTE,
  buildMatte,
  compositeMatte,
  type MatteBackground,
  type MatteSettings,
} from '../../core/smart/matte';
import type { RgbaImage } from '../../core/smart/enhance';
import { SmartMediaService } from '../../core/smart/smart-media.service';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Slider } from '../../shared/ui/slider/slider';
import { SmartSourcePicker } from './smart-source-picker';

type BackgroundMode = 'transparent' | 'colour' | 'image';

/**
 * Background remover — classical matting, labelled as such.
 *
 * The mask comes from a border colour estimate plus a flood fill from the frame edge, then
 * feathered and shrunk. It handles plain walls, product shots, documents and screenshots well;
 * hair-level edges, glass and busy backgrounds are called out as limitations rather than
 * papered over with a blur.
 */
@Component({
  selector: 'hds-smart-background',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, AppIcon, Slider, SmartSourcePicker],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.background.title')" [subtitle]="i18n.t('smart.background.desc')" />

      <p class="smart__note">{{ i18n.t('smart.background.methodNote') }}</p>

      @if (!source()) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="background" [size]="26" /></span>
          <h2>{{ i18n.t('smart.background.emptyTitle') }}</h2>
          <p>{{ i18n.t('smart.background.emptyBody') }}</p>
          <hds-button icon="folderOpen" (pressed)="pickerOpen.set(true)">{{ i18n.t('smart.source.pick') }}</hds-button>
        </div>
      } @else {
        <div class="smart__preview">
          <img [src]="preview() ?? source()?.url ?? ''" alt="" />
          @if (busy()) {
            <span class="smart__busy">{{ i18n.t('smart.working') }}</span>
          }
        </div>

        <div class="smart__meta">
          <span>{{ i18n.t('smart.background.kept', { percent: keptPercent() }) }}</span>
          <button type="button" class="smart__link" (click)="pickerOpen.set(true)">{{ i18n.t('smart.changeMedia') }}</button>
        </div>

        @if (keptPercent() > 96) {
          <p class="smart__warn">{{ i18n.t('smart.background.busyWarning') }}</p>
        }
        @if (keptPercent() < 6) {
          <p class="smart__warn">{{ i18n.t('smart.background.overcutWarning') }}</p>
        }

        <hds-slider
          [label]="i18n.t('smart.background.tolerance')"
          [value]="settings().tolerance"
          [min]="6"
          [max]="140"
          [resettable]="true"
          [resetTo]="DEFAULT.tolerance"
          (valueChange)="updateSetting('tolerance', $event)"
        />
        <hds-slider
          [label]="i18n.t('smart.background.feather')"
          [value]="settings().feather"
          [min]="0"
          [max]="6"
          [resettable]="true"
          [resetTo]="DEFAULT.feather"
          (valueChange)="updateSetting('feather', $event)"
        />
        <hds-slider
          [label]="i18n.t('smart.background.shrink')"
          [value]="settings().shrink"
          [min]="0"
          [max]="4"
          [resettable]="true"
          [resetTo]="DEFAULT.shrink"
          (valueChange)="updateSetting('shrink', $event)"
        />

        <h3 class="smart__heading">{{ i18n.t('smart.background.replacement') }}</h3>
        <div class="studio__chips">
          <button type="button" class="studio__chip" [class.is-active]="mode() === 'transparent'" (click)="setMode('transparent')">
            {{ i18n.t('smart.background.transparent') }}
          </button>
          <button type="button" class="studio__chip" [class.is-active]="mode() === 'colour'" (click)="setMode('colour')">
            {{ i18n.t('smart.background.colour') }}
          </button>
          <button type="button" class="studio__chip" [class.is-active]="mode() === 'image'" (click)="setMode('image')">
            {{ i18n.t('smart.background.image') }}
          </button>
        </div>

        @if (mode() === 'colour') {
          <div class="smart__swatches">
            @for (swatch of swatches; track swatch) {
              <button
                type="button"
                class="smart__swatch"
                [style.background]="swatch"
                [class.is-active]="colour() === swatch"
                [attr.aria-label]="swatch"
                (click)="pickColour(swatch)"
              ></button>
            }
          </div>
        }
        @if (mode() === 'image') {
          <div class="studio__chips">
            <hds-button variant="secondary" icon="folderOpen" (pressed)="backgroundPicker.set(true)">
              {{ i18n.t('smart.background.pickImage') }}
            </hds-button>
          </div>
        }

        <p class="smart__note">{{ i18n.t('smart.background.limitNote') }}</p>

        <div class="smart__actions">
          <hds-button icon="save" [block]="true" [disabled]="busy()" [loading]="exporting()" (pressed)="exportPng()">
            {{ i18n.t('smart.exportPng') }}
          </hds-button>
        </div>
      }
    </div>

    <hds-smart-source [(open)]="pickerOpen" kind="image" (picked)="adopt($event)" />
    <hds-smart-source [(open)]="backgroundPicker" kind="image" (picked)="adoptBackground($event)" />
  `,
})
export class SmartBackgroundPage {
  protected readonly i18n = inject(TranslationService);
  private readonly imports = inject(SmartMediaService);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);

  protected readonly DEFAULT = DEFAULT_MATTE;
  protected readonly swatches = COLOR_SWATCHES;

  protected readonly pickerOpen = signal(false);
  protected readonly backgroundPicker = signal(false);
  protected readonly source = signal<ImportedMedia | null>(null);
  protected readonly preview = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly exporting = signal(false);
  protected readonly settings = signal<MatteSettings>(DEFAULT_MATTE);
  protected readonly mode = signal<BackgroundMode>('transparent');
  protected readonly colour = signal<string>(COLOR_SWATCHES[2] ?? '#ffffff');
  protected readonly keptPercent = signal(100);

  private working: RgbaImage | null = null;
  private mask: Uint8ClampedArray | null = null;
  private backdrop: RgbaImage | null = null;
  private pending = 0;

  protected readonly canExport = computed(() => !!this.source() && !this.busy());

  async adopt(media: ImportedMedia): Promise<void> {
    this.source.set(media);
    this.preview.set(null);
    this.busy.set(true);
    try {
      const { image } = await this.imports.loadPixels(media, 1280);
      this.working = image;
      this.recompute();
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async adoptBackground(media: ImportedMedia): Promise<void> {
    try {
      const { image } = await this.imports.loadPixels(media, 1280);
      this.backdrop = image;
      this.mode.set('image');
      this.paint();
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    }
  }

  protected updateSetting(key: keyof MatteSettings, value: number): void {
    this.settings.update((current) => ({ ...current, [key]: value }));
    const token = ++this.pending;
    setTimeout(() => {
      if (token === this.pending) this.recompute();
    }, 110);
  }

  protected setMode(mode: BackgroundMode): void {
    this.mode.set(mode);
    this.paint();
  }

  protected pickColour(value: string): void {
    this.colour.set(value);
    this.mode.set('colour');
    this.paint();
  }

  protected async exportPng(): Promise<void> {
    const media = this.source();
    if (!media || this.exporting()) return;
    this.exporting.set(true);
    try {
      // Full resolution is capped: a 24 MP flood fill would be slow and memory-hungry on a
      // mid-range phone, and the note under the controls tells the user that.
      const full = await this.imports.loadFullPixels(media);
      const scaled = this.scaleForExport(full, 3000);
      const matte = buildMatte(scaled, this.settings());
      const composite = compositeMatte(scaled, matte.mask, this.backgroundFor(scaled));
      const blob = await this.imports.toBlob(composite, 'image/png');
      const record = await this.exporter.export({
        category: 'edited-photo',
        tool: 'background-remover',
        fileName: creationFileName('PHOTO', 'png'),
        mimeType: 'image/png',
        kind: 'image',
        width: composite.width,
        height: composite.height,
        blob,
      });
      if (record) this.toast.show('toast.exported', { tone: 'success' });
    } catch {
      this.toast.show('error.exportFailed', { tone: 'error' });
    } finally {
      this.exporting.set(false);
    }
  }

  private recompute(): void {
    const image = this.working;
    if (!image) return;
    const matte = buildMatte(image, this.settings());
    this.mask = matte.mask;
    this.keptPercent.set(Math.round(matte.keptRatio * 100));
    this.paint();
  }

  private paint(): void {
    const image = this.working;
    const mask = this.mask;
    if (!image || !mask) return;
    const composite = compositeMatte(image, mask, this.backgroundFor(image));
    const canvas = this.imports.toCanvas(composite);
    if (this.mode() !== 'transparent') {
      this.preview.set(canvas.toDataURL('image/jpeg', 0.9));
      return;
    }
    // Transparency preview: draw a checkerboard behind the cutout so the user can see it.
    const view = document.createElement('canvas');
    view.width = canvas.width;
    view.height = canvas.height;
    const context = view.getContext('2d');
    if (!context) return;
    const size = 12;
    for (let y = 0; y < view.height; y += size) {
      for (let x = 0; x < view.width; x += size) {
        context.fillStyle = ((x / size + y / size) | 0) % 2 === 0 ? '#e8e8e3' : '#cfcfc8';
        context.fillRect(x, y, size, size);
      }
    }
    context.drawImage(canvas, 0, 0);
    this.preview.set(view.toDataURL('image/png'));
  }

  private backgroundFor(image: RgbaImage): MatteBackground {
    if (this.mode() === 'colour') return { kind: 'colour', colour: hexToRgb(this.colour()) };
    if (this.mode() === 'image' && this.backdrop) return { kind: 'image', image: this.backdrop };
    if (this.mode() === 'image') return { kind: 'transparent' };
    return { kind: 'transparent' };
  }

  private scaleForExport(image: RgbaImage, maxEdge: number): RgbaImage {
    const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    if (scale >= 1) return image;
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const source = this.imports.toCanvas(image);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return image;
    context.drawImage(source, 0, 0, width, height);
    const data = context.getImageData(0, 0, width, height);
    return { data: data.data, width, height };
  }
}

function hexToRgb(hex: string): readonly [number, number, number] {
  const clean = hex.replace('#', '');
  const value = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const int = parseInt(value, 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}
