import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { creationFileName } from '../../../core/models/creation.model';
import { MediaStore } from '../../../core/services/media-store';
import { ToastService } from '../../../core/services/toast.service';
import { clampToSource, fitWithin } from '../../../core/studio/photo-edit';
import { MediaImportService, type ImportedMedia } from '../../../core/studio/media-import.service';
import { createCanvas, encodeCanvas, loadImageFromUrl, type LoadedImage } from '../../../core/studio/raster';
import { StudioExportService } from '../../../core/studio/studio-export.service';
import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../../../shared/ui/icon/app-icon';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { Button } from '../../../shared/ui/button/button';
import { Sheet } from '../../../shared/ui/sheet/sheet';
import { Slider } from '../../../shared/ui/slider/slider';

export type ImageToolMode = 'resize' | 'compress' | 'convert';

interface FormatOption {
  readonly id: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly label: string;
  readonly quality: boolean;
}

const FORMATS: readonly FormatOption[] = [
  { id: 'image/jpeg', label: 'JPEG', quality: true },
  { id: 'image/png', label: 'PNG', quality: false },
  { id: 'image/webp', label: 'WEBP', quality: true },
];

const PRESETS: readonly number[] = [320, 640, 1080, 1440, 1920];

/**
 * Image utilities: resize, compress and convert.
 *
 * All three share one preview and one encode path, so there is a single place where
 * "preserve the original, write a new file" happens.
 */
@Component({
  selector: 'app-image-tools-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, IconButton, Button, Sheet, Slider],
  templateUrl: './image-tools.page.html',
  styleUrl: './image-tools.page.scss',
})
export class ImageToolsPage implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly mode = signal<ImageToolMode>('resize');
  protected readonly formats = FORMATS;
  protected readonly presets = PRESETS;
  protected readonly source = signal<ImportedMedia | null>(null);
  protected readonly format = signal<FormatOption['id']>('image/jpeg');
  protected readonly quality = signal(85);
  protected readonly width = signal(1080);
  protected readonly height = signal(1080);
  protected readonly lockRatio = signal(true);
  protected readonly pickerOpen = signal(false);
  protected readonly resultSize = signal<number | null>(null);
  protected readonly version = signal(0);

  protected readonly busy = this.exporter.progress;
  protected readonly libraryImages = computed(() =>
    this.media.libraryItems().filter((item) => item.kind === 'image'),
  );
  protected readonly titleKey = computed(() => {
    switch (this.mode()) {
      case 'compress':
        return 'studio.imageTools.compressTitle';
      case 'convert':
        return 'studio.imageTools.convertTitle';
      default:
        return 'studio.imageTools.resizeTitle';
    }
  });
  protected readonly outputSize = computed(() => {
    const source = this.source();
    if (!source) return { width: 0, height: 0, upscaleBlocked: false };
    return clampToSource(this.width(), this.height(), source.width, source.height);
  });

  private loaded: LoadedImage | null = null;

  constructor() {
    const mode = (this.route.snapshot.data['mode'] as ImageToolMode | undefined) ?? 'resize';
    this.mode.set(mode);

    effect(() => {
      this.source();
      this.version();
      queueMicrotask(() => this.render());
    });
  }

  ngOnDestroy(): void {
    this.loaded?.close();
    this.source()?.release();
  }

  protected async pickFile(): Promise<void> {
    const files = await this.imports.pickFiles('image', false).catch(() => []);
    if (files[0]) await this.adopt(files[0]);
  }

  protected async openLibrary(id: string): Promise<void> {
    this.pickerOpen.set(false);
    const item = this.media.item(id) ?? this.media.libraryItems().find((entry) => entry.id === id);
    if (!item) return;
    const imported = await this.imports.fromLibrary(item).catch(() => null);
    if (imported) await this.adopt(imported);
  }

  private async adopt(imported: ImportedMedia): Promise<void> {
    try {
      this.loaded?.close();
      this.loaded = await loadImageFromUrl(imported.url);
      this.source.set(imported);
      this.width.set(imported.width);
      this.height.set(imported.height);
      this.resultSize.set(null);
      this.version.update((value) => value + 1);
    } catch {
      this.toast.show('error.unsupportedFormat', { tone: 'error' });
    }
  }

  protected setWidth(value: number): void {
    const width = Math.max(16, Math.round(value));
    this.width.set(width);
    const source = this.source();
    if (this.lockRatio() && source) {
      this.height.set(Math.max(16, Math.round(width * (source.height / source.width))));
    }
  }

  protected setHeight(value: number): void {
    const height = Math.max(16, Math.round(value));
    this.height.set(height);
    const source = this.source();
    if (this.lockRatio() && source) {
      this.width.set(Math.max(16, Math.round(height * (source.width / source.height))));
    }
  }

  protected applyPreset(value: number): void {
    const source = this.source();
    if (!source) return;
    if (this.mode() === 'resize') {
      this.setWidth(value);
    } else {
      this.setWidth(Math.min(value, source.width));
    }
  }

  protected toggleRatio(): void {
    this.lockRatio.update((value) => !value);
  }

  protected setFormat(id: FormatOption['id']): void {
    this.format.set(id);
  }

  protected async runExport(): Promise<void> {
    const source = this.source();
    const image = this.loaded;
    if (!source || !image) return;

    const size = this.outputSize();
    if (size.upscaleBlocked) this.toast.show('editor.export.noUpscale', { tone: 'info' });

    const canvas = createCanvas(size.width, size.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.source, 0, 0, size.width, size.height);

    const format = this.format();
    let blob: Blob;
    try {
      blob = await encodeCanvas(canvas, {
        mimeType: format,
        quality: format === 'image/png' ? undefined : this.quality() / 100,
      });
    } catch {
      this.toast.show('error.exportFailed', { tone: 'error' });
      return;
    }

    if (blob.type !== format) {
      // Some engines silently ignore an unsupported type (e.g. WEBP on old WebViews).
      this.toast.show('studio.imageTools.formatUnsupported', { tone: 'info' });
      return;
    }

    this.resultSize.set(blob.size);
    await this.exporter.export({
      category: 'edited-photo',
      tool: `image-${this.mode()}`,
      fileName: creationFileName(`IMG-${this.mode().toUpperCase()}`, format),
      mimeType: format,
      kind: 'image',
      width: size.width,
      height: size.height,
      blob,
    });
  }

  protected goBack(): void {
    void this.router.navigate(['/tools']);
  }

  private render(): void {
    const canvas = this.canvasRef()?.nativeElement;
    const image = this.loaded;
    if (!canvas || !image) return;
    const size = fitWithin(image.width, image.height, 720, 460);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.source, 0, 0, size.width, size.height);
  }
}
