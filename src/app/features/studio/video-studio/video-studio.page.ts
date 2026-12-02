import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import type { TranslationKey } from '../../../i18n/translations/en';
import { MediaStore } from '../../../core/services/media-store';
import { ToastService } from '../../../core/services/toast.service';
import { MediaImportService, type ImportedMedia } from '../../../core/studio/media-import.service';
import { STUDIO_ENGINE, type StudioExportOutcome } from '../../../core/studio/studio-engine';
import { StudioExportService } from '../../../core/studio/studio-export.service';
import type { VideoInfo, VideoPreset } from '../../../core/studio/studio-types';
import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../../../shared/ui/icon/app-icon';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { Button } from '../../../shared/ui/button/button';
import { Sheet } from '../../../shared/ui/sheet/sheet';

type VideoMode = 'edit' | 'merge' | 'gif' | 'convert';

interface PresetOption {
  readonly id: VideoPreset;
  readonly labelKey: TranslationKey;
}

const PRESETS: readonly PresetOption[] = [
  { id: 'original', labelKey: 'studio.video.preset.original' },
  { id: 'high', labelKey: 'studio.video.preset.high' },
  { id: 'balanced', labelKey: 'studio.video.preset.balanced' },
  { id: 'small', labelKey: 'studio.video.preset.small' },
];

/**
 * Video studio: information, trim, mute, compression and frame capture.
 *
 * Heavy lifting happens on the device through MediaExtractor/MediaMuxer/MediaCodec; the
 * browser can only report metadata and grab a frame, and says so instead of pretending.
 */
@Component({
  selector: 'app-video-studio-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, IconButton, Button, Sheet],
  templateUrl: './video-studio.page.html',
  styleUrl: './video-studio.page.scss',
})

export class VideoStudioPage implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  private readonly route = inject(ActivatedRoute);
  protected readonly media = inject(MediaStore);
  private readonly imports = inject(MediaImportService);
  private readonly studio = inject(STUDIO_ENGINE);
  private readonly exporter = inject(StudioExportService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('video');

  protected readonly presets = PRESETS;
  protected readonly capabilities = this.studio.capabilities();
  protected readonly source = signal<ImportedMedia | null>(null);
  protected readonly info = signal<VideoInfo | null>(null);
  protected readonly infoLoading = signal(false);
  protected readonly playing = signal(false);
  protected readonly muted = signal(false);
  protected readonly currentMs = signal(0);
  protected readonly startMs = signal(0);
  protected readonly endMs = signal(0);
  protected readonly preset = signal<VideoPreset>('balanced');
  protected readonly pickerOpen = signal(false);
  protected readonly processing = signal(false);

  /* ── Completion modes (merge / GIF / convert share this studio) ─────── */
  protected readonly mode = signal<VideoMode>(
    ((this.route.snapshot.data['mode'] as VideoMode | undefined) ?? 'edit'),
  );
  protected readonly modeTitle = computed(() => {
    switch (this.mode()) {
      case 'merge':
        return this.i18n.t('tool.merge.name');
      case 'gif':
        return this.i18n.t('tool.gif.name');
      case 'convert':
        return this.i18n.t('tool.converter.name');
      default:
        return this.i18n.t('studio.video.title');
    }
  });
  protected readonly mergeSupported = this.capabilities.videoMerge;
  protected readonly gifSupported = this.capabilities.videoGif;
  protected readonly convertSupported = this.capabilities.videoConvert;
  protected readonly clips = signal<readonly ImportedMedia[]>([]);
  protected readonly mergeNote = signal<TranslationKey | null>(null);
  protected readonly gifFps = signal(10);
  protected readonly gifWidth = signal(480);
  protected readonly gifLoop = signal(true);
  protected readonly gifHeight = computed(() => {
    const info = this.info();
    if (!info || !info.width) return 270;
    const height = Math.round((this.gifWidth() * info.height) / info.width);
    return Math.max(16, height - (height % 2));
  });

  protected readonly trimSupported = this.capabilities.videoTrim;
  protected readonly compressSupported = this.capabilities.videoCompress;
  protected readonly muteSupported = this.capabilities.videoMute;
  protected readonly frameSupported = this.capabilities.videoFrame;

  protected readonly durationMs = computed(() => this.info()?.durationMs ?? 0);
  protected readonly selectionLabel = computed(
    () =>
      `${this.i18n.formatDuration(this.startMs() / 1000)} – ${this.i18n.formatDuration(this.endMs() / 1000)}`,
  );
  protected readonly libraryVideos = computed(() =>
    this.media.libraryItems().filter((item) => item.kind === 'video'),
  );
  protected readonly startPercent = computed(() =>
    this.durationMs() ? (this.startMs() / this.durationMs()) * 100 : 0,
  );
  protected readonly endPercent = computed(() =>
    this.durationMs() ? (this.endMs() / this.durationMs()) * 100 : 100,
  );
  protected readonly playheadPercent = computed(() =>
    this.durationMs() ? (this.currentMs() / this.durationMs()) * 100 : 0,
  );

  ngOnDestroy(): void {
    this.source()?.release();
    for (const clip of this.clips()) clip.release();
  }

  protected async pickFile(): Promise<void> {
    const files = await this.imports.pickFiles('video', false).catch(() => []);
    if (files[0]) await this.adopt(files[0]);
  }

  /* ── merge ──────────────────────────────────────────────────────────── */

  protected async pickClips(): Promise<void> {
    const files = await this.imports.pickFiles('video', true).catch(() => []);
    if (files.length) {
      this.clips.update((current) => [...current, ...files].slice(0, 10));
      this.mergeNote.set(null);
    }
  }

  protected async addLibraryClip(id: string): Promise<void> {
    this.pickerOpen.set(false);
    const item = this.media.item(id);
    if (!item) return;
    const imported = await this.imports.fromLibrary(item).catch(() => null);
    if (imported) {
      this.clips.update((current) => [...current, imported].slice(0, 10));
      this.mergeNote.set(null);
    }
  }

  protected moveClip(index: number, direction: -1 | 1): void {
    const next = [...this.clips()];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    this.clips.set(next);
  }

  protected removeClip(index: number): void {
    const next = [...this.clips()];
    const [removed] = next.splice(index, 1);
    removed?.release();
    this.clips.set(next);
  }

  protected async merge(): Promise<void> {
    const clips = this.clips();
    if (clips.length < 2 || this.processing()) return;
    this.processing.set(true);
    this.mergeNote.set(null);
    try {
      const outcome = await this.studio.mergeVideos({
        uris: clips.map((clip) => clip.uri),
        fileName: 'HDS-MERGED.mp4',
      });
      this.exporter.adopt(outcome);
      this.mergeNote.set(outcome.audioKept ? null : 'studio.video.mergeAudioDropped');
    } catch (error) {
      this.exporter.reportFailure(error);
    } finally {
      this.processing.set(false);
    }
  }

  /* ── GIF / convert / cancel ─────────────────────────────────────────── */

  protected async exportGif(): Promise<void> {
    const source = this.source();
    if (!source || this.processing()) return;
    this.processing.set(true);
    try {
      const outcome = await this.studio.createGif({
        uri: source.uri,
        url: source.url,
        fileName: 'HDS-GIF.gif',
        startMs: this.startMs(),
        endMs: this.endMs(),
        fps: this.gifFps(),
        width: this.gifWidth(),
        height: this.gifHeight(),
        loop: this.gifLoop(),
      });
      this.exporter.adopt(outcome);
    } catch (error) {
      this.exporter.reportFailure(error);
    } finally {
      this.processing.set(false);
    }
  }

  protected async convert(): Promise<void> {
    const source = this.source();
    if (!source || this.processing()) return;
    this.processing.set(true);
    try {
      const outcome = await this.studio.convertVideo({
        url: source.url,
        uri: source.uri,
        fileName: source.fileName,
        startMs: this.startMs(),
        endMs: this.endMs(),
        preset: this.preset(),
      });
      this.exporter.adopt(outcome);
    } catch (error) {
      this.exporter.reportFailure(error);
    } finally {
      this.processing.set(false);
    }
  }

  protected async cancelProcessing(): Promise<void> {
    await this.studio.cancelVideoWork();
  }

  protected setGifFps(event: Event): void {
    this.gifFps.set(Number((event.target as HTMLSelectElement).value) || 10);
  }

  protected setGifWidth(event: Event): void {
    this.gifWidth.set(Number((event.target as HTMLSelectElement).value) || 480);
  }

  protected async openLibrary(id: string): Promise<void> {
    this.pickerOpen.set(false);
    const item = this.media.item(id) ?? this.media.libraryItems().find((entry) => entry.id === id);
    if (!item) return;
    const imported = await this.imports.fromLibrary(item).catch(() => null);
    if (imported) await this.adopt(imported);
  }

  private async adopt(imported: ImportedMedia): Promise<void> {
    this.source.set(imported);
    this.startMs.set(0);
    this.endMs.set(imported.durationMs ?? 0);
    this.currentMs.set(0);
    this.infoLoading.set(true);
    try {
      const info = await this.studio.videoInfo(imported.url);
      this.info.set({
        ...info,
        durationMs: info.durationMs || imported.durationMs || 0,
        width: info.width || imported.width,
        height: info.height || imported.height,
        sizeBytes: info.sizeBytes || imported.sizeBytes,
        fileName: imported.fileName,
        mimeType: imported.mimeType,
      });
      this.endMs.set(info.durationMs || imported.durationMs || 0);
    } catch {
      this.info.set(null);
      this.toast.show('error.videoDecode', { tone: 'error' });
    } finally {
      this.infoLoading.set(false);
    }
  }

  /* ── playback ───────────────────────────────────────────────────────── */

  protected togglePlay(): void {
    const video = this.videoRef()?.nativeElement;
    if (!video) return;
    if (video.paused) {
      if (video.currentTime * 1000 < this.startMs() || video.currentTime * 1000 > this.endMs()) {
        video.currentTime = this.startMs() / 1000;
      }
      void video.play();
      this.playing.set(true);
    } else {
      video.pause();
      this.playing.set(false);
    }
  }

  protected onTimeUpdate(): void {
    const video = this.videoRef()?.nativeElement;
    if (!video) return;
    const ms = video.currentTime * 1000;
    this.currentMs.set(ms);
    if (ms >= this.endMs()) {
      video.pause();
      this.playing.set(false);
      video.currentTime = this.endMs() / 1000;
    }
  }

  protected toggleMute(): void {
    const video = this.videoRef()?.nativeElement;
    const next = !this.muted();
    this.muted.set(next);
    if (video) video.muted = next;
  }

  protected startTrimDrag(event: PointerEvent, handle: 'start' | 'end' | 'playhead'): void {
    const track = (event.currentTarget as HTMLElement).closest('.timeline__track') as HTMLElement | null;
    const duration = this.durationMs();
    if (!track || !duration) return;
    event.preventDefault();
    const rect = track.getBoundingClientRect();

    const move = (moveEvent: PointerEvent) => {
      const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width));
      const ms = Math.round(ratio * duration);
      if (handle === 'start') this.startMs.set(Math.min(ms, this.endMs() - 200));
      else if (handle === 'end') this.endMs.set(Math.max(ms, this.startMs() + 200));
      else {
        this.currentMs.set(ms);
        const video = this.videoRef()?.nativeElement;
        if (video) video.currentTime = ms / 1000;
      }
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
  }

  /* ── actions ────────────────────────────────────────────────────────── */

  private async run(action: () => Promise<StudioExportOutcome>): Promise<void> {
    if (this.processing()) return;
    this.processing.set(true);
    try {
      const outcome = await action();
      this.exporter.adopt(outcome);
    } catch (error) {
      this.exporter.reportFailure(error);
    } finally {
      this.processing.set(false);
    }
  }

  protected trim(): void {
    const source = this.source();
    if (!source) return;
    void this.run(() =>
      this.studio.trimVideo({
        url: source.url,
        uri: source.uri,
        fileName: source.fileName,
        startMs: this.startMs(),
        endMs: this.endMs(),
        mute: false,
      }),
    );
  }

  protected toggleMuteExport(): void {
    const source = this.source();
    if (!source) return;
    void this.run(() =>
      this.studio.muteVideo({
        url: source.url,
        uri: source.uri,
        fileName: source.fileName,
        startMs: this.startMs(),
        endMs: this.endMs(),
        mute: true,
      }),
    );
  }

  protected compress(): void {
    const source = this.source();
    if (!source) return;
    void this.run(() =>
      this.studio.compressVideo({
        url: source.url,
        uri: source.uri,
        fileName: source.fileName,
        startMs: this.startMs(),
        endMs: this.endMs(),
        preset: this.preset(),
      }),
    );
  }

  protected captureFrame(): void {
    const source = this.source();
    if (!source) return;
    void this.run(() =>
      this.studio.captureFrame({
        url: source.url,
        uri: source.uri,
        fileName: source.fileName,
        atMs: this.currentMs(),
      }),
    );
  }

  protected goBack(): void {
    void this.router.navigate(['/create']);
  }
}
