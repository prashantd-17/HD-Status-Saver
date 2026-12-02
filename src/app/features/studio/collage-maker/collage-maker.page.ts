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
import { Router } from '@angular/router';

import { creationFileName } from '../../../core/models/creation.model';
import { MediaStore } from '../../../core/services/media-store';
import { ToastService } from '../../../core/services/toast.service';
import {
  MAX_COLLAGE,
  MIN_COLLAGE,
  defaultLayout,
  layoutById,
  layoutsFor,
  type CollageLayout,
} from '../../../core/studio/collage-layouts';
import { renderCollage, type CollageCell } from '../../../core/studio/collage-render';
import { MediaImportService, type ImportedMedia } from '../../../core/studio/media-import.service';
import { loadImageFromUrl, releaseUrl } from '../../../core/studio/raster';
import { StudioExportService } from '../../../core/studio/studio-export.service';
import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../../../shared/ui/icon/app-icon';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { Button } from '../../../shared/ui/button/button';
import { Sheet } from '../../../shared/ui/sheet/sheet';
import { Slider } from '../../../shared/ui/slider/slider';

interface CollageEntry {
  readonly media: ImportedMedia;
  readonly source: CanvasImageSource;
  offsetX: number;
  offsetY: number;
  zoom: number;
}

interface CollageAspect {
  readonly id: '1:1' | '4:5' | '9:16';
  readonly width: number;
  readonly height: number;
}

const ASPECTS: readonly CollageAspect[] = [
  { id: '1:1', width: 1600, height: 1600 },
  { id: '4:5', width: 1440, height: 1800 },
  { id: '9:16', width: 1080, height: 1920 },
];

const BACKGROUNDS: readonly string[] = ['#f5f5f0', '#ffffff', '#183b35', '#0e1512', '#ffd9a0', '#a9c7ad'];

/**
 * Collage maker: 2–9 images, real layouts, per-frame pan/zoom, and an export rendered from
 * the same layout maths the preview uses.
 */
@Component({
  selector: 'app-collage-maker-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, IconButton, Button, Sheet, Slider],
  templateUrl: './collage-maker.page.html',
  styleUrl: './collage-maker.page.scss',
})
export class CollageMakerPage implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly aspects = ASPECTS;
  protected readonly backgrounds = BACKGROUNDS;
  protected readonly minImages = MIN_COLLAGE;
  protected readonly maxImages = MAX_COLLAGE;

  protected readonly entries = signal<readonly CollageEntry[]>([]);
  protected readonly layoutId = signal(defaultLayout(2).id);
  protected readonly spacing = signal(6);
  protected readonly radius = signal(14);
  protected readonly background = signal('#f5f5f0');
  protected readonly aspectId = signal<CollageAspect['id']>('1:1');
  protected readonly selectedIndex = signal(0);
  protected readonly pickerOpen = signal(false);
  protected readonly replaceMode = signal(false);
  protected readonly exporting = false;
  protected readonly version = signal(0);

  protected readonly busy = this.exporter.progress;
  protected readonly libraryImages = computed(() =>
    this.media.libraryItems().filter((item) => item.kind === 'image'),
  );
  protected readonly count = computed(() => this.entries().length);
  protected readonly layout = computed<CollageLayout>(
    () => layoutById(this.layoutId()) ?? defaultLayout(Math.max(MIN_COLLAGE, this.count())),
  );
  protected readonly availableLayouts = computed(() => layoutsFor(Math.max(MIN_COLLAGE, this.count())));
  protected readonly aspect = computed(
    () => ASPECTS.find((entry) => entry.id === this.aspectId()) ?? ASPECTS[0],
  );

  constructor() {
    effect(() => {
      this.entries();
      this.layoutId();
      this.spacing();
      this.radius();
      this.background();
      this.aspectId();
      this.version();
      queueMicrotask(() => this.render());
    });
  }

  ngOnDestroy(): void {
    for (const entry of this.entries()) {
      entry.media.release();
      releaseUrl(entry.media.url);
    }
  }

  protected async addImages(): Promise<void> {
    const remaining = MAX_COLLAGE - this.count();
    if (remaining <= 0) {
      this.toast.show('collage.limit', { tone: 'info' });
      return;
    }
    const files = await this.imports.pickFiles('image', true).catch(() => []);
    await this.append(files.slice(0, remaining));
  }

  protected async addFromLibrary(id: string): Promise<void> {
    const item = this.media.item(id) ?? this.media.libraryItems().find((entry) => entry.id === id);
    if (!item) return;
    const imported = await this.imports.fromLibrary(item).catch(() => null);
    if (!imported) return;
    await this.append([imported]);
    this.pickerOpen.set(false);
  }

  private async append(list: readonly ImportedMedia[]): Promise<void> {
    if (!list.length) return;
    const additions: CollageEntry[] = [];
    for (const media of list) {
      if (this.count() + additions.length >= MAX_COLLAGE) break;
      try {
        const loaded = await loadImageFromUrl(media.url);
        additions.push({
          media,
          source: loaded.source,
          offsetX: 0,
          offsetY: 0,
          zoom: 1,
        });
      } catch {
        this.toast.show('error.unsupportedFormat', { tone: 'error' });
      }
    }
    if (!additions.length) return;
    const next = [...this.entries(), ...additions];
    this.entries.set(next);
    this.layoutId.set(defaultLayout(next.length).id);
    this.version.update((value) => value + 1);
  }

  protected removeEntry(index: number): void {
    const entry = this.entries()[index];
    if (!entry) return;
    entry.media.release();
    releaseUrl(entry.media.url);
    const next = this.entries().filter((_, position) => position !== index);
    this.entries.set(next);
    this.selectedIndex.set(Math.max(0, Math.min(index, next.length - 1)));
    if (next.length >= MIN_COLLAGE) this.layoutId.set(defaultLayout(next.length).id);
    this.version.update((value) => value + 1);
  }

  protected replaceWith(media: ImportedMedia, index: number): void {
    const entries = [...this.entries()];
    const previous = entries[index];
    void loadImageFromUrl(media.url).then((loaded) => {
      previous?.media.release();
      entries[index] = { media, source: loaded.source, offsetX: 0, offsetY: 0, zoom: 1 };
      this.entries.set([...entries]);
      this.version.update((value) => value + 1);
    });
  }

  protected selectCell(index: number): void {
    this.selectedIndex.set(index);
  }

  protected setLayout(id: string): void {
    const layout = layoutById(id);
    if (!layout || layout.count !== this.count()) return;
    this.layoutId.set(id);
  }

  protected panCell(event: PointerEvent): void {
    const index = this.selectedIndex();
    const entry = this.entries()[index];
    const canvas = this.canvasRef()?.nativeElement;
    if (!entry || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const origin = { x: entry.offsetX, y: entry.offsetY };

    const move = (moveEvent: PointerEvent) => {
      const dx = ((moveEvent.clientX - event.clientX) / rect.width) * 2;
      const dy = ((moveEvent.clientY - event.clientY) / rect.height) * 2;
      const entries = [...this.entries()];
      entries[index] = {
        ...entry,
        offsetX: clamp(origin.x + dx, -1, 1),
        offsetY: clamp(origin.y + dy, -1, 1),
      };
      this.entries.set(entries);
      this.version.update((value) => value + 1);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
  }

  protected zoomCell(value: number): void {
    const index = this.selectedIndex();
    const entry = this.entries()[index];
    if (!entry) return;
    const entries = [...this.entries()];
    entries[index] = { ...entry, zoom: value };
    this.entries.set(entries);
    this.version.update((value) => value + 1);
  }

  protected selectedEntry = computed(() => this.entries()[this.selectedIndex()] ?? null);

  protected async runExport(): Promise<void> {
    if (this.count() < MIN_COLLAGE) {
      this.toast.show('collage.needMore', { tone: 'info' });
      return;
    }
    const size = this.aspect();
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderCollage(ctx, this.spec(size.width, size.height));

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92),
    ).catch(() => null);
    if (!blob) {
      this.toast.show('error.exportFailed', { tone: 'error' });
      return;
    }
    await this.exporter.export({
      category: 'collage',
      tool: 'collage-maker',
      fileName: creationFileName('COLLAGE', 'image/jpeg'),
      mimeType: 'image/jpeg',
      kind: 'image',
      width: size.width,
      height: size.height,
      blob,
    });
  }

  protected goBack(): void {
    void this.router.navigate(['/create']);
  }

  private spec(width: number, height: number) {
    const cells: (CollageCell | null)[] = this.entries().map((entry) => ({
      source: entry.source,
      width: entry.media.width,
      height: entry.media.height,
      offsetX: entry.offsetX,
      offsetY: entry.offsetY,
      zoom: entry.zoom,
    }));
    return {
      width,
      height,
      background: this.background(),
      spacing: this.spacing() * (width / 1000),
      radius: this.radius() * (width / 1000),
      layout: this.layout(),
      cells,
    };
  }

  private render(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const aspect = this.aspect();
    const scale = Math.min(560 / aspect.width, 520 / aspect.height, 1);
    canvas.width = Math.round(aspect.width * scale);
    canvas.height = Math.round(aspect.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderCollage(ctx, this.spec(canvas.width, canvas.height));
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
