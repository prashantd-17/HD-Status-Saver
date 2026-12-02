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

import type { TranslationKey } from '../../../i18n/translations/en';
import { MediaStore } from '../../../core/services/media-store';
import { ToastService } from '../../../core/services/toast.service';
import {
  ADJUSTMENT_CONTROLS,
  ASPECT_PRESETS,
  DEFAULT_PHOTO_EDIT,
  NEUTRAL_ADJUSTMENTS,
  PHOTO_FILTERS,
  adjustmentsForFilter,
  clampToSource,
  effectiveCrop,
  fitWithin,
  hasEdits,
  orientedSize,
  type AspectRatioId,
  type CropBox,
  type PhotoAdjustments,
  type PhotoEditState,
  type PhotoFilterId,
} from '../../../core/studio/photo-edit';
import { History } from '../../../core/studio/history';
import { MediaImportService, type ImportedMedia } from '../../../core/studio/media-import.service';
import {
  drawPhoto,
  loadImageFromUrl,
  type LoadedImage,
} from '../../../core/studio/raster';
import { StudioExportService } from '../../../core/studio/studio-export.service';
import { creationFileName } from '../../../core/models/creation.model';
import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../../../shared/ui/icon/app-icon';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { Button } from '../../../shared/ui/button/button';
import { Sheet } from '../../../shared/ui/sheet/sheet';
import { Slider } from '../../../shared/ui/slider/slider';

type PhotoTool = 'crop' | 'adjust' | 'filters' | 'transform';
type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp';

const PREVIEW_MAX_WIDTH = 960;
const PREVIEW_MAX_HEIGHT = 620;

/**
 * Photo editor.
 *
 * The source image is decoded once and never rewritten: every change updates a typed edit
 * state, the preview re-renders from that state, and the export applies it at full
 * resolution. Undo/redo therefore cannot degrade the picture.
 */
@Component({
  selector: 'app-photo-editor-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, IconButton, Button, Sheet, Slider],
  templateUrl: './photo-editor.page.html',
  styleUrl: './photo-editor.page.scss',
})
export class PhotoEditorPage implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly tools: readonly { id: PhotoTool; labelKey: TranslationKey; icon: 'crop' | 'filters' | 'enhance' | 'rotateCw' }[] = [
    { id: 'crop', labelKey: 'tool.crop.name', icon: 'crop' },
    { id: 'adjust', labelKey: 'tool.enhance.name', icon: 'enhance' },
    { id: 'filters', labelKey: 'tool.filters.name', icon: 'filters' },
    { id: 'transform', labelKey: 'editor.tool.transform', icon: 'rotateCw' },
  ];

  protected readonly aspects = ASPECT_PRESETS;
  protected readonly filterPresets = PHOTO_FILTERS;
  protected readonly adjustmentControls = ADJUSTMENT_CONTROLS;

  protected readonly source = signal<ImportedMedia | null>(null);
  protected readonly edit = signal<PhotoEditState>(DEFAULT_PHOTO_EDIT);
  protected readonly tool = signal<PhotoTool>('adjust');
  protected readonly comparing = signal(false);
  protected readonly loading = signal(false);
  protected readonly pickerOpen = signal(false);
  protected readonly exportOpen = signal(false);

  protected readonly exportFormats: readonly { mime: ExportFormat; label: string }[] = [
    { mime: 'image/jpeg', label: 'JPEG' },
    { mime: 'image/png', label: 'PNG' },
    { mime: 'image/webp', label: 'WEBP' },
  ];
  protected readonly exportFormat = signal<ExportFormat>('image/jpeg');
  protected readonly exportQuality = signal(92);
  protected readonly customSize = signal(false);
  protected readonly aspectLocked = signal(true);
  protected readonly outputWidth = signal(0);
  protected readonly outputHeight = signal(0);

  private history = new History<PhotoEditState>(DEFAULT_PHOTO_EDIT, 40);
  private readonly historyVersion = signal(0);
  private loaded: LoadedImage | null = null;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly canUndo = computed(() => {
    this.historyVersion();
    return this.history.canUndo;
  });
  protected readonly canRedo = computed(() => {
    this.historyVersion();
    return this.history.canRedo;
  });
  protected readonly dirty = computed(() => hasEdits(this.edit()));
  protected readonly busy = this.exporter.progress;

  protected readonly libraryImages = computed(() =>
    this.media.libraryItems().filter((item) => item.kind === 'image'),
  );

  protected readonly oriented = computed(() => {
    const source = this.source();
    if (!source) return { width: 1, height: 1 };
    return orientedSize(source.width, source.height, this.edit().transform.rotate);
  });

  protected readonly cropBox = computed<CropBox | null>(() => {
    const source = this.source();
    if (!source) return null;
    return effectiveCrop(source.width, source.height, this.edit());
  });

  /** Crop rectangle as 0…1 of the oriented frame, for the overlay. */
  protected readonly cropPercent = computed(() => {
    const crop = this.cropBox();
    const size = this.oriented();
    if (!crop) return null;
    return {
      left: (crop.x / size.width) * 100,
      top: (crop.y / size.height) * 100,
      width: (crop.width / size.width) * 100,
      height: (crop.height / size.height) * 100,
    };
  });

  protected readonly outputSize = computed(() => {
    const crop = this.cropBox();
    if (!crop) return { width: 0, height: 0 };
    if (!this.customSize()) {
      return { width: Math.round(crop.width), height: Math.round(crop.height) };
    }
    return { width: Math.round(this.outputWidth()), height: Math.round(this.outputHeight()) };
  });

  constructor() {
    effect(() => {
      // Any of these inputs changes the picture; re-render from the original each time.
      this.source();
      this.edit();
      this.comparing();
      queueMicrotask(() => this.render());
    });

    const requested = this.route.snapshot.queryParamMap.get('item');
    if (requested) void this.openLibraryItem(requested);
  }

  ngOnDestroy(): void {
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.release();
  }

  /* ── importing ──────────────────────────────────────────────────────── */

  protected async pickFile(): Promise<void> {
    await this.guard(async () => {
      const files = await this.imports.pickFiles('image', false);
      const file = files[0];
      if (file) await this.adopt(file);
    });
  }

  protected async openLibraryItem(id: string): Promise<void> {
    const item = this.media.item(id) ?? this.media.libraryItems().find((entry) => entry.id === id);
    if (!item) return;
    await this.guard(async () => {
      this.pickerOpen.set(false);
      await this.adopt(await this.imports.fromLibrary(item));
    });
  }

  private async adopt(imported: ImportedMedia): Promise<void> {
    this.loading.set(true);
    try {
      this.release();
      this.loaded = await loadImageFromUrl(imported.url);
      this.source.set(imported);
      this.history.reset(DEFAULT_PHOTO_EDIT);
      this.edit.set(DEFAULT_PHOTO_EDIT);
      this.historyVersion.update((value) => value + 1);
      this.customSize.set(false);
    } catch {
      this.toast.show('error.unsupportedFormat', { tone: 'error' });
    } finally {
      this.loading.set(false);
    }
  }

  private release(): void {
    this.loaded?.close();
    this.loaded = null;
    this.source()?.release();
  }

  private async guard(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'PICKER_CANCELLED' || code === 'CANCELLED') return;
      this.toast.show(code === 'UNSUPPORTED_FORMAT' ? 'error.unsupportedFormat' : 'error.importFailed', {
        tone: 'error',
      });
    }
  }

  /* ── editing ────────────────────────────────────────────────────────── */

  private apply(next: PhotoEditState, commit = true): void {
    this.edit.set(next);
    if (!commit) return;
    if (this.commitTimer) clearTimeout(this.commitTimer);
    // Sliders fire continuously; one history entry goes in when the user pauses.
    this.commitTimer = setTimeout(() => this.commit(), 320);
  }

  private commit(): void {
    this.history.push(this.edit());
    this.historyVersion.update((value) => value + 1);
  }

  protected setAspect(aspect: AspectRatioId): void {
    this.apply({ ...this.edit(), aspect, transform: { ...this.edit().transform, crop: null } });
  }

  protected adjust(key: keyof PhotoAdjustments, value: number): void {
    const adjustments = { ...this.edit().adjustments, [key]: value };
    this.apply({ ...this.edit(), adjustments });
  }

  protected resetAdjustment(key: keyof PhotoAdjustments): void {
    const adjustments = { ...this.edit().adjustments, [key]: NEUTRAL_ADJUSTMENTS[key] };
    this.apply({ ...this.edit(), adjustments });
  }

  protected resetAll(): void {
    this.apply({ ...DEFAULT_PHOTO_EDIT, aspect: this.edit().aspect });
    this.commit();
  }

  protected pickFilter(id: PhotoFilterId): void {
    this.apply(
      { ...this.edit(), filter: id, adjustments: adjustmentsForFilter(id) },
    );
    this.commit();
  }

  protected rotate(): void {
    const rotate = ((this.edit().transform.rotate + 90) % 360) as 0 | 90 | 180 | 270;
    this.apply({
      ...this.edit(),
      transform: { ...this.edit().transform, rotate, crop: null },
    });
    this.commit();
  }

  protected toggleFlip(axis: 'flipX' | 'flipY'): void {
    const transform = this.edit().transform;
    this.apply({ ...this.edit(), transform: { ...transform, [axis]: !transform[axis] } });
    this.commit();
  }

  protected undo(): void {
    this.edit.set(this.history.undo());
    this.historyVersion.update((value) => value + 1);
  }

  protected redo(): void {
    this.edit.set(this.history.redo());
    this.historyVersion.update((value) => value + 1);
  }

  protected goBack(): void {
    void this.router.navigate(['/create']);
  }

  /* ── crop overlay ───────────────────────────────────────────────────── */

  protected startCropDrag(event: PointerEvent, mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'): void {
    const source = this.source();
    const crop = this.cropBox();
    const stage = (event.currentTarget as HTMLElement).closest('.studio__stage') as HTMLElement | null;
    if (!source || !crop || !stage) return;
    event.preventDefault();
    const bounds = stage.getBoundingClientRect();
    const size = this.oriented();
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = crop;

    const move = (moveEvent: PointerEvent) => {
      const dx = ((moveEvent.clientX - startX) / bounds.width) * size.width;
      const dy = ((moveEvent.clientY - startY) / bounds.height) * size.height;
      let next = { ...origin };
      const minWidth = Math.max(32, size.width * 0.08);
      const minHeight = Math.max(32, size.height * 0.08);

      if (mode === 'move') {
        next.x = clamp(origin.x + dx, 0, size.width - origin.width);
        next.y = clamp(origin.y + dy, 0, size.height - origin.height);
      } else {
        if (mode === 'nw' || mode === 'sw') {
          const right = origin.x + origin.width;
          next.x = clamp(origin.x + dx, 0, right - minWidth);
          next.width = right - next.x;
        }
        if (mode === 'ne' || mode === 'se') {
          next.width = clamp(origin.width + dx, minWidth, size.width - origin.x);
        }
        if (mode === 'nw' || mode === 'ne') {
          const bottom = origin.y + origin.height;
          next.y = clamp(origin.y + dy, 0, bottom - minHeight);
          next.height = bottom - next.y;
        }
        if (mode === 'sw' || mode === 'se') {
          next.height = clamp(origin.height + dy, minHeight, size.height - origin.y);
        }
      }

      this.edit.set({
        ...this.edit(),
        transform: { ...this.edit().transform, crop: next },
      });
    };

    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      this.commit();
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
  }

  /* ── export ─────────────────────────────────────────────────────────── */

  protected openExport(): void {
    const crop = this.cropBox();
    if (!crop) return;
    this.outputWidth.set(Math.round(crop.width));
    this.outputHeight.set(Math.round(crop.height));
    this.exportOpen.set(true);
  }

  protected setOutputWidth(value: number): void {
    const width = Math.max(16, Math.round(value));
    this.outputWidth.set(width);
    const crop = this.cropBox();
    if (this.aspectLocked() && crop) {
      this.outputHeight.set(Math.max(16, Math.round(width * (crop.height / crop.width))));
    }
  }

  protected setOutputHeight(value: number): void {
    const height = Math.max(16, Math.round(value));
    this.outputHeight.set(height);
    const crop = this.cropBox();
    if (this.aspectLocked() && crop) {
      this.outputWidth.set(Math.max(16, Math.round(height * (crop.width / crop.height))));
    }
  }

  protected toggleAspectLock(): void {
    this.aspectLocked.update((value) => !value);
  }

  protected setQuality(value: number): void {
    this.exportQuality.set(Math.round(value));
  }

  protected async runExport(): Promise<void> {
    const source = this.source();
    const image = this.loaded;
    const crop = this.cropBox();
    if (!source || !image || !crop) return;

    const format = this.exportFormat();
    const requested = this.outputSize();
    const safe = clampToSource(requested.width, requested.height, crop.width, crop.height);
    if (safe.upscaleBlocked) {
      this.toast.show('editor.export.noUpscale', { tone: 'info' });
    }

    const canvas = document.createElement('canvas');
    canvas.width = safe.width;
    canvas.height = safe.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPhoto(ctx, image, this.edit(), { width: safe.width, height: safe.height });

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, format, format === 'image/png' ? undefined : this.exportQuality() / 100),
    ).catch(() => null);

    if (!blob) {
      this.toast.show('error.exportFailed', { tone: 'error' });
      return;
    }

    const record = await this.exporter.export({
      category: 'edited-photo',
      tool: 'photo-editor',
      fileName: creationFileName('PHOTO', format),
      mimeType: format,
      kind: 'image',
      width: safe.width,
      height: safe.height,
      blob,
    });
    if (record) this.exportOpen.set(false);
  }

  /* ── preview ────────────────────────────────────────────────────────── */

  private render(): void {
    const canvas = this.canvasRef()?.nativeElement;
    const source = this.source();
    const image = this.loaded;
    if (!canvas || !source || !image) return;

    const state = this.comparing()
      ? { ...this.edit(), adjustments: NEUTRAL_ADJUSTMENTS, filter: 'none' as PhotoFilterId }
      : this.edit();
    const crop = effectiveCrop(source.width, source.height, state);
    const size = fitWithin(crop.width, crop.height, PREVIEW_MAX_WIDTH, PREVIEW_MAX_HEIGHT);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPhoto(ctx, image, state, size);
  }

  protected showOriginal(): void {
    this.comparing.set(true);
  }

  protected hideOriginal(): void {
    this.comparing.set(false);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
