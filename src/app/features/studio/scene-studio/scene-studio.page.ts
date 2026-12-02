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

import { MediaStore } from '../../../core/services/media-store';
import { ToastService } from '../../../core/services/toast.service';
import { creationFileName } from '../../../core/models/creation.model';
import type { CreationCategory } from '../../../core/models/creation.model';
import { History } from '../../../core/studio/history';
import { MediaImportService, type ImportedMedia } from '../../../core/studio/media-import.service';
import { loadImageFromUrl, releaseUrl } from '../../../core/studio/raster';
import { hitTest, renderScene, type AssetMap } from '../../../core/studio/scene-render';
import { StudioExportService } from '../../../core/studio/studio-export.service';
import {
  COLOR_SWATCHES,
  FONT_SIZE_STEPS,
  GRADIENT_PRESETS,
  PATTERN_IDS,
  SCENE_SIZES,
  SHAPE_PRESETS,
  STICKERS,
  TEMPLATE_ORDER,
  TEXT_ALIGNMENTS,
  addElement,
  buildTemplate,
  createImageElement,
  createShapeElement,
  createStickerElement,
  createTextElement,
  duplicateElement,
  emptyScene,
  gradientBackground,
  imageBackground,
  moveLayer,
  removeElement,
  replaceElement,
  sceneAspectSize,
  solidBackground,
  type LayerMove,
  type PatternId,
  type Scene,
  type SceneAspectId,
  type SceneElement,
  type SceneText,
  type TextAlign,
} from '../../../core/studio/scene.model';
import { QUOTE_SAMPLES } from '../../../core/studio/quote-samples';
import { TranslationService } from '../../../i18n/translation.service';
import type { TranslationKey } from '../../../i18n/translations/en';
import { AppIcon } from '../../../shared/ui/icon/app-icon';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { Button } from '../../../shared/ui/button/button';
import { Sheet } from '../../../shared/ui/sheet/sheet';
import { Slider } from '../../../shared/ui/slider/slider';

export type SceneStudioMode = 'status' | 'quote' | 'meme';
type Panel = 'background' | 'text' | 'image' | 'shape' | 'sticker' | 'layers' | 'template';

const PANELS: readonly { id: Panel; labelKey: TranslationKey; icon: 'palette' | 'text' | 'image' | 'crop' | 'sticker' | 'layers' | 'template' }[] = [
  { id: 'background', labelKey: 'studio.panel.background', icon: 'palette' },
  { id: 'text', labelKey: 'studio.panel.text', icon: 'text' },
  { id: 'image', labelKey: 'studio.panel.image', icon: 'image' },
  { id: 'shape', labelKey: 'studio.panel.shape', icon: 'crop' },
  { id: 'sticker', labelKey: 'studio.panel.sticker', icon: 'sticker' },
  { id: 'layers', labelKey: 'studio.panel.layers', icon: 'layers' },
  { id: 'template', labelKey: 'studio.panel.template', icon: 'template' },
];

/**
 * The canvas studio behind the Status Creator, the Quote card and the Meme maker.
 *
 * One component, one scene model: templates, text, images, shapes, stickers and layers all
 * edit the same JSON document, and the export renders that document at full resolution.
 */
@Component({
  selector: 'app-scene-studio-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, IconButton, Button, Sheet, Slider],
  templateUrl: './scene-studio.page.html',
  styleUrl: './scene-studio.page.scss',
})
export class SceneStudioPage implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly mode = signal<SceneStudioMode>('status');
  protected readonly panels = PANELS;
  protected readonly panel = signal<Panel>('background');
  protected readonly scene = signal<Scene>(emptyScene());
  protected readonly selectedId = signal<string | null>(null);
  protected readonly pickerOpen = signal(false);
  protected readonly exportOpen = signal(false);
  protected readonly exportQuality = signal(92);
  protected readonly aspect = signal<SceneAspectId>('9:16');

  protected readonly sizes = SCENE_SIZES;
  protected readonly swatches = COLOR_SWATCHES;
  protected readonly gradients = GRADIENT_PRESETS;
  protected readonly patterns = PATTERN_IDS;
  protected readonly shapes = SHAPE_PRESETS;
  protected readonly stickers = STICKERS;
  protected readonly templates = TEMPLATE_ORDER;
  protected readonly fontSizes = FONT_SIZE_STEPS;
  protected readonly alignments = TEXT_ALIGNMENTS;
  protected readonly samples = QUOTE_SAMPLES;

  private readonly assetVersion = signal(0);
  private readonly assets = new Map<string, CanvasImageSource>();
  private readonly assetUrls = new Map<string, string>();
  private history = new History<Scene>(emptyScene(), 30);
  private readonly historyVersion = signal(0);

  protected readonly selected = computed<SceneElement | null>(() => {
    const id = this.selectedId();
    return id ? (this.scene().elements.find((element) => element.id === id) ?? null) : null;
  });
  protected readonly selectedText = computed<SceneText | null>(() => {
    const element = this.selected();
    return element?.type === 'text' ? element : null;
  });
  protected readonly layers = computed(() => [...this.scene().elements].reverse());

  /** Layer rows show a localised element name, never a raw model type. */
  protected layerLabelKey(layer: SceneElement): TranslationKey {
    switch (layer.type) {
      case 'text':
        return 'studio.panel.text';
      case 'image':
        return 'studio.panel.image';
      case 'shape':
        return 'studio.panel.shape';
      default:
        return 'studio.panel.sticker';
    }
  }
  protected readonly canUndo = computed(() => {
    this.historyVersion();
    return this.history.canUndo;
  });
  protected readonly canRedo = computed(() => {
    this.historyVersion();
    return this.history.canRedo;
  });
  protected readonly busy = this.exporter.progress;
  protected readonly libraryImages = computed(() =>
    this.media.libraryItems().filter((item) => item.kind === 'image'),
  );
  protected readonly titleKey = computed(() => {
    switch (this.mode()) {
      case 'quote':
        return 'studio.quote.title';
      case 'meme':
        return 'studio.meme.title';
      default:
        return 'studio.status.title';
    }
  });

  constructor() {
    const mode = (this.route.snapshot.data['mode'] as SceneStudioMode | undefined) ?? 'status';
    this.mode.set(mode);
    this.resetForMode(mode);
    this.adoptCaptionFromRoute();

    effect(() => {
      this.scene();
      this.selectedId();
      this.assetVersion();
      queueMicrotask(() => this.render());
    });
  }

  ngOnDestroy(): void {
    for (const url of this.assetUrls.values()) releaseUrl(url);
    this.assets.clear();
    this.assetUrls.clear();
  }

  /**
   * The Smart assistant hands a finished caption over in the URL instead of duplicating any
   * editing UI: `?caption=…` adds it as an editable text layer on top of the template.
   */
  private adoptCaptionFromRoute(): void {
    const caption = this.route.snapshot.queryParamMap.get('caption')?.trim();
    if (!caption) return;
    const scene = this.scene();
    const element = createTextElement(caption.slice(0, 220), scene, {
      y: Math.round(scene.height * 0.62),
      fontSize: 64,
      fontWeight: 600,
      lineHeight: 1.3,
      shadow: true,
    });
    this.commit(addElement(scene, element));
    this.selectedId.set(element.id);
  }

  /* ── document state ─────────────────────────────────────────────────── */

  private resetForMode(mode: SceneStudioMode): void {
    const size = sceneAspectSize('9:16');
    let scene: Scene;
    if (mode === 'meme') {
      scene = {
        width: size.width,
        height: size.height,
        background: solidBackground('#0e1512'),
        elements: [
          createTextElement(this.i18n.t('memes.defaultTop'), size, {
            y: Math.round(size.height * 0.06),
            fontSize: 84,
            uppercase: true,
            shadow: true,
            stroke: true,
            strokeColor: '#000000',
          }),
          createTextElement(this.i18n.t('memes.defaultBottom'), size, {
            y: Math.round(size.height * 0.78),
            fontSize: 84,
            uppercase: true,
            shadow: true,
            stroke: true,
            strokeColor: '#000000',
          }),
        ],
      };
    } else if (mode === 'quote') {
      const sample = QUOTE_SAMPLES[0];
      scene = {
        width: size.width,
        height: size.height,
        background: gradientBackground('#183b35', '#416b55', 150),
        elements: [
          createTextElement(this.i18n.t(sample.textKey), size, {
            y: Math.round(size.height * 0.3),
            height: Math.round(size.height * 0.34),
            fontSize: 88,
            fontWeight: 600,
            lineHeight: 1.35,
          }),
          createTextElement(this.i18n.t(sample.authorKey), size, {
            y: Math.round(size.height * 0.7),
            height: 120,
            fontSize: 48,
            fontWeight: 500,
            color: '#a9c7ad',
          }),
        ],
      };
    } else {
      scene = buildTemplate(
        'celebration',
        size,
        {
          title: this.i18n.t('template.celebration.title'),
          subtitle: this.i18n.t('template.subtitle'),
        },
      );
    }
    this.scene.set(scene);
    this.history.reset(scene);
    this.historyVersion.update((value) => value + 1);
    this.selectedId.set(scene.elements[0]?.id ?? null);
  }

  private commit(next: Scene): void {
    this.scene.set(next);
    this.history.push(next);
    this.historyVersion.update((value) => value + 1);
  }

  protected undo(): void {
    this.history.push(this.scene());
    this.scene.set(this.history.undo());
    this.historyVersion.update((value) => value + 1);
  }

  protected redo(): void {
    this.scene.set(this.history.redo());
    this.historyVersion.update((value) => value + 1);
  }

  protected goBack(): void {
    void this.router.navigate(['/create']);
  }

  /* ── selection and direct manipulation ──────────────────────────────── */

  protected onStagePointer(event: PointerEvent): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * this.scene().width;
    const y = ((event.clientY - rect.top) / rect.height) * this.scene().height;
    const hit = [...this.scene().elements].reverse().find((element) => hitTest(element, x, y));
    this.selectedId.set(hit?.id ?? null);
    if (!hit) return;
    this.startDrag(event, hit, x, y);
  }

  private startDrag(event: PointerEvent, element: SceneElement, startX: number, startY: number): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = this.scene().width / rect.width;
    const scaleY = this.scene().height / rect.height;
    const origin = { x: element.x, y: element.y };

    const move = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - event.clientX) * scaleX;
      const dy = (moveEvent.clientY - event.clientY) * scaleY;
      const next: SceneElement = {
        ...element,
        x: clamp(origin.x + dx, -element.width + 24, this.scene().width - 24),
        y: clamp(origin.y + dy, -element.height + 24, this.scene().height - 24),
      };
      this.scene.set(replaceElement(this.scene(), next));
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      this.commit(this.scene());
      void startX;
      void startY;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
  }

  protected resizeSelected(event: PointerEvent): void {
    const element = this.selected();
    const canvas = this.canvasRef()?.nativeElement;
    if (!element || !canvas) return;
    event.stopPropagation();
    const rect = canvas.getBoundingClientRect();
    const scale = this.scene().width / rect.width;
    const origin = { width: element.width, height: element.height };

    const move = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - event.clientX) * scale;
      const next: SceneElement = {
        ...element,
        width: Math.max(40, Math.min(this.scene().width, origin.width + dx)),
        height: Math.max(40, Math.min(this.scene().height, origin.height + dx * (origin.height / origin.width))),
      };
      this.scene.set(replaceElement(this.scene(), next));
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      this.commit(this.scene());
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
  }

  protected selectionBox(): { left: number; top: number; width: number; height: number } | null {
    const element = this.selected();
    const scene = this.scene();
    if (!element) return null;
    return {
      left: (element.x / scene.width) * 100,
      top: (element.y / scene.height) * 100,
      width: (element.width / scene.width) * 100,
      height: (element.height / scene.height) * 100,
    };
  }

  /* ── background ─────────────────────────────────────────────────────── */

  protected setAspect(id: SceneAspectId): void {
    const size = sceneAspectSize(id);
    this.aspect.set(id);
    const scale = size.width / this.scene().width;
    const scene: Scene = {
      ...this.scene(),
      width: size.width,
      height: size.height,
      elements: this.scene().elements.map((element) => ({
        ...element,
        x: element.x * scale,
        y: element.y * (size.height / this.scene().height),
        width: element.width * scale,
        height: element.height * scale,
      })),
    };
    this.commit(scene);
  }

  protected setSolid(color: string): void {
    this.commit({ ...this.scene(), background: solidBackground(color) });
  }

  protected setGradient(index: number): void {
    const preset = this.gradients[index];
    this.commit({ ...this.scene(), background: gradientBackground(preset.from, preset.to, preset.angle) });
  }

  protected setPattern(pattern: PatternId): void {
    const current = this.scene().background;
    const color = current.kind === 'solid' || current.kind === 'pattern' ? current.color : '#183b35';
    this.commit({
      ...this.scene(),
      background: { kind: 'pattern', pattern, color, accent: '#a9c7ad' },
    });
  }

  /* ── elements ───────────────────────────────────────────────────────── */

  protected addText(): void {
    const element = createTextElement(this.i18n.t('studio.text.placeholder'), this.scene());
    this.commit(addElement(this.scene(), element));
    this.selectedId.set(element.id);
    this.panel.set('text');
  }

  protected addShape(shape: 'rect' | 'circle' | 'line' | 'ring'): void {
    const element = createShapeElement(shape, this.scene());
    this.commit(addElement(this.scene(), element));
    this.selectedId.set(element.id);
  }

  protected addSticker(glyph: string): void {
    const element = createStickerElement(glyph, this.scene());
    this.commit(addElement(this.scene(), element));
    this.selectedId.set(element.id);
  }

  protected async addFromLibrary(id: string): Promise<void> {
    const item = this.media.item(id) ?? this.media.libraryItems().find((entry) => entry.id === id);
    if (!item) return;
    const imported = await this.imports.fromLibrary(item).catch(() => null);
    if (!imported) return;
    await this.adoptImage(imported);
    this.pickerOpen.set(false);
  }

  protected async pickImage(): Promise<void> {
    const files = await this.imports.pickFiles('image', false).catch(() => []);
    const file = files[0];
    if (file) await this.adoptImage(file);
    this.pickerOpen.set(false);
  }

  private async adoptImage(imported: ImportedMedia): Promise<void> {
    const assetId = `asset-${this.assets.size + 1}`;
    try {
      const loaded = await loadImageFromUrl(imported.url);
      this.assets.set(assetId, loaded.source);
      this.assetUrls.set(assetId, imported.url);
      this.assetVersion.update((value) => value + 1);

      const current = this.selected();
      if (this.mode() === 'meme' || (current === null && this.scene().elements.length <= 1)) {
        this.commit({ ...this.scene(), background: imageBackground({ id: assetId, url: imported.url, width: loaded.width, height: loaded.height }) });
      } else {
        const element = createImageElement(
          { id: assetId, url: imported.url, width: loaded.width, height: loaded.height },
          this.scene(),
        );
        this.commit(addElement(this.scene(), element));
        this.selectedId.set(element.id);
        this.panel.set('image');
      }
    } catch {
      this.toast.show('error.unsupportedFormat', { tone: 'error' });
    }
  }

  protected updateText(patch: Partial<Omit<SceneText, 'type' | 'id'>>): void {
    const element = this.selectedText();
    if (!element) return;
    this.commit(replaceElement(this.scene(), { ...element, ...patch }));
  }

  protected updateElement(patch: Partial<SceneElement>): void {
    const element = this.selected();
    if (!element) return;
    this.commit(replaceElement(this.scene(), { ...element, ...patch } as SceneElement));
  }

  protected deleteSelected(): void {
    const element = this.selected();
    if (!element) return;
    this.commit(removeElement(this.scene(), element.id));
    this.selectedId.set(null);
  }

  protected duplicateSelected(): void {
    const element = this.selected();
    if (!element) return;
    const next = duplicateElement(this.scene(), element.id);
    this.commit(next);
    this.selectedId.set(next.elements[next.elements.length - 1]?.id ?? element.id);
  }

  protected reorder(move: LayerMove): void {
    const element = this.selected();
    if (!element) return;
    this.commit(moveLayer(this.scene(), element.id, move));
  }

  protected selectLayer(id: string): void {
    this.selectedId.set(id);
  }

  protected applyTemplate(id: string): void {
    const size = sceneAspectSize(this.aspect());
    const scene = buildTemplate(id, size, {
      title: this.i18n.t(`template.${id}.title` as TranslationKey),
      subtitle: this.i18n.t('template.subtitle'),
    });
    this.commit(scene);
    this.selectedId.set(scene.elements[1]?.id ?? null);
  }

  protected applyQuote(index: number): void {
    const sample = this.samples[index];
    const size = sceneAspectSize(this.aspect());
    const scene: Scene = {
      width: size.width,
      height: size.height,
      background: gradientBackground('#183b35', '#416b55', 150),
      elements: [
        createTextElement(this.i18n.t(sample.textKey), size, {
          y: Math.round(size.height * 0.3),
          height: Math.round(size.height * 0.34),
          fontSize: 88,
          fontWeight: 600,
          lineHeight: 1.35,
        }),
        createTextElement(this.i18n.t(sample.authorKey), size, {
          y: Math.round(size.height * 0.7),
          height: 120,
          fontSize: 48,
          fontWeight: 500,
          color: '#a9c7ad',
        }),
      ],
    };
    this.commit(scene);
    this.selectedId.set(scene.elements[0]?.id ?? null);
  }

  protected setAlignment(align: TextAlign): void {
    this.updateText({ align });
  }

  /* ── export ─────────────────────────────────────────────────────────── */

  protected async runExport(): Promise<void> {
    const canvas = document.createElement('canvas');
    const scene = this.scene();
    canvas.width = scene.width;
    canvas.height = scene.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderScene(ctx, scene, this.assets as AssetMap);

    const format = 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, format, this.exportQuality() / 100),
    ).catch(() => null);
    if (!blob) {
      this.toast.show('error.exportFailed', { tone: 'error' });
      return;
    }

    const category: CreationCategory = this.mode() === 'status' ? 'created-status' : 'quote-meme';
    const prefix = this.mode() === 'status' ? 'STATUS' : this.mode() === 'quote' ? 'QUOTE' : 'MEME';
    const record = await this.exporter.export({
      category,
      tool: `${this.mode()}-creator`,
      fileName: creationFileName(prefix, format),
      mimeType: format,
      kind: 'image',
      width: scene.width,
      height: scene.height,
      blob,
    });
    if (record) this.exportOpen.set(false);
  }

  private render(): void {
    const canvas = this.canvasRef()?.nativeElement;
    const scene = this.scene();
    if (!canvas) return;
    const maxWidth = 720;
    const maxHeight = 600;
    const scale = Math.min(maxWidth / scene.width, maxHeight / scene.height, 1);
    canvas.width = Math.round(scene.width * scale);
    canvas.height = Math.round(scene.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderScene(ctx, scene, this.assets as AssetMap, scale);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
