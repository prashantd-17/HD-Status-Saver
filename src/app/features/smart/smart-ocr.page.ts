import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';

import { Capacitor } from '@capacitor/core';

import { MediaStore } from '../../core/services/media-store';
import { ToastService } from '../../core/services/toast.service';
import { MediaImportService, type ImportedMedia } from '../../core/studio/media-import.service';
import { OCR_SUPPORTED_LANGUAGES, OCR_UNSUPPORTED_LANGUAGES, SmartOcrService } from '../../core/smart/smart-ocr.service';
import { OcrTextStore } from '../../core/smart/ocr-text.store';
import { copyText, exportTextFile, saveText } from '../../core/smart/smart-text-export';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { SmartSourcePicker } from './smart-source-picker';

/**
 * Text recognition.
 *
 * Android runs ML Kit's bundled Latin + Devanagari models, fully offline. Everything else —
 * including the whole browser build — is shown as unsupported with the reason, never as a
 * disabled-but-looks-working button.
 */
@Component({
  selector: 'hds-smart-ocr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, AppIcon, SmartSourcePicker],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.ocr.title')" [subtitle]="i18n.t('smart.ocr.desc')" />

      @if (!engine.available) {
        <div class="smart__empty">
          <span class="smart__emptyIcon"><hds-icon name="text" [size]="26" /></span>
          <h2>{{ i18n.t('smart.ocr.unavailableTitle') }}</h2>
          <p>{{ i18n.t('smart.ocr.unavailableBody') }}</p>
        </div>
      } @else {
        <p class="smart__note">{{ i18n.t('smart.ocr.modelNote') }}</p>

        @if (!source()) {
          <div class="smart__empty">
            <span class="smart__emptyIcon"><hds-icon name="text" [size]="26" /></span>
            <h2>{{ i18n.t('smart.ocr.emptyTitle') }}</h2>
            <p>{{ i18n.t('smart.ocr.emptyBody') }}</p>
            <div class="smart__inline">
              <hds-button icon="folderOpen" (pressed)="pickerOpen.set(true)">{{ i18n.t('smart.source.pick') }}</hds-button>
              @if (cameraAvailable) {
                <hds-button variant="secondary" icon="camera" (pressed)="capture()">{{ i18n.t('smart.ocr.camera') }}</hds-button>
              }
            </div>
          </div>
        } @else {
          <div class="smart__preview smart__preview--small">
            <img [src]="source()?.url ?? ''" alt="" />
            @if (busy()) {
              <span class="smart__busy">{{ i18n.t('smart.ocr.reading') }}</span>
            }
          </div>

          <div class="studio__chips">
            <hds-button icon="text" [loading]="busy()" (pressed)="extract()">{{ i18n.t('smart.ocr.extract') }}</hds-button>
            <hds-button variant="ghost" icon="folderOpen" (pressed)="pickerOpen.set(true)">{{ i18n.t('smart.changeMedia') }}</hds-button>
            @if (cameraAvailable) {
              <hds-button variant="ghost" icon="camera" (pressed)="capture()">{{ i18n.t('smart.ocr.camera') }}</hds-button>
            }
          </div>

          @if (error()) {
            <p class="smart__warn">{{ i18n.t('smart.ocr.failed') }}</p>
          }

          @if (text()) {
            <label class="smart__field">
              <span>{{ i18n.t('smart.ocr.result') }}</span>
              <textarea
                #resultBox
                rows="8"
                [value]="text()"
                [placeholder]="i18n.t('smart.ocr.editHint')"
                (input)="onTextEdit($event)"
              ></textarea>
            </label>

            <p class="smart__hint">{{ i18n.t('smart.ocr.scriptLabel', { script: i18n.t(scriptKey()) }) }}</p>

            <div class="smart__actions">
              <hds-button variant="secondary" icon="copy" [block]="true" (pressed)="copyAll()">
                {{ i18n.t('common.copyAll') }}
              </hds-button>
              <hds-button variant="secondary" icon="copy" [block]="true" (pressed)="copySelection()">
                {{ i18n.t('smart.ocr.copySelection') }}
              </hds-button>
              <hds-button variant="secondary" icon="save" [block]="true" (pressed)="saveResult()">
                {{ i18n.t('common.saveText') }}
              </hds-button>
              <hds-button variant="secondary" icon="download" [block]="true" (pressed)="exportTxt()">
                {{ i18n.t('smart.ocr.exportTxt') }}
              </hds-button>
              <hds-button variant="ghost" icon="share" [block]="true" (pressed)="share()">
                {{ i18n.t('common.share') }}
              </hds-button>
              <hds-button variant="ghost" icon="rotateCcw" [block]="true" (pressed)="clear()">
                {{ i18n.t('common.clear') }}
              </hds-button>
            </div>
          } @else if (!busy()) {
            <p class="smart__hint">{{ i18n.t('smart.ocr.idleHint') }}</p>
          }
        }

        <h3 class="smart__heading">{{ i18n.t('smart.ocr.scripts') }}</h3>
        <p class="smart__hint">{{ i18n.t('smart.ocr.supportedList') }}</p>
        <p class="smart__warn">{{ i18n.t('smart.ocr.unsupportedList') }}</p>
      }
    </div>

    <hds-smart-source [(open)]="pickerOpen" kind="image" (picked)="adopt($event)" />
  `,
})
export class SmartOcrPage {
  protected readonly i18n = inject(TranslationService);
  protected readonly engine = inject(SmartOcrService);
  private readonly imports = inject(MediaImportService);
  private readonly ocrText = inject(OcrTextStore);
  private readonly mediaStore = inject(MediaStore);
  private readonly toast = inject(ToastService);

  private readonly resultBox = viewChild<ElementRef<HTMLTextAreaElement>>('resultBox');

  protected readonly pickerOpen = signal(false);
  protected readonly source = signal<ImportedMedia | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal(false);
  protected readonly text = signal('');
  protected readonly script = signal<'latin' | 'devanagari' | 'mixed' | 'unknown'>('unknown');

  /** A browser can route the picker to the camera; native has no camera plugin here. */
  protected readonly cameraAvailable = !Capacitor.isNativePlatform();

  protected readonly supported = OCR_SUPPORTED_LANGUAGES;
  protected readonly unsupported = OCR_UNSUPPORTED_LANGUAGES;

  constructor() {
    // Referenced by the template so the language lists stay visible to the type checker.
    void this.supported;
    void this.unsupported;
  }

  protected adopt(media: ImportedMedia): void {
    this.source.set(media);
    this.text.set('');
    this.error.set(false);
    this.script.set('unknown');
  }

  protected async capture(): Promise<void> {
    try {
      const media = await this.imports.captureImage();
      if (media) this.adopt(media);
    } catch {
      this.toast.show('error.importFailed', { tone: 'error' });
    }
  }

  protected async extract(): Promise<void> {
    const media = this.source();
    if (!media || this.busy()) return;
    this.busy.set(true);
    this.error.set(false);
    try {
      const outcome = await this.engine.recognize(media.uri);
      this.text.set(outcome.text);
      this.script.set(outcome.script);
      // Keep the recognised text on-device so Smart Search can find this photo by words
      // inside it. Only library items can be keyed into the search pool (see indexText),
      // so a one-off picked file is never indexed under a synthetic id.
      if (outcome.text.trim()) this.indexText(media, outcome.text);
      if (!outcome.text) this.toast.show('smart.ocr.emptyResult', { tone: 'info' });
    } catch {
      this.error.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  /** Store recognised text only when the source is a library record the search pool knows. */
  private indexText(media: ImportedMedia, text: string): void {
    const known = this.mediaStore.libraryItems().some((item) => item.id === media.id);
    if (known) this.ocrText.put(media.id, text, this.script());
  }

  protected scriptKey() {
    switch (this.script()) {
      case 'latin':
        return 'smart.ocr.scriptLatin';
      case 'devanagari':
        return 'smart.ocr.scriptDevanagari';
      case 'mixed':
        return 'smart.ocr.scriptMixed';
      default:
        return 'smart.ocr.scriptUnknown';
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }

  /** User edits to recognised text are indexed too — search should find the final words. */
  protected onTextEdit(event: Event): void {
    const next = this.value(event);
    this.text.set(next);
    const media = this.source();
    if (media && next.trim()) this.indexText(media, next);
  }

  protected async copyAll(): Promise<void> {
    const copied = await copyText(this.text());
    this.toast.show(copied ? 'toast.copied' : 'toast.copyFailed', { tone: copied ? 'success' : 'error' });
  }

  protected async copySelection(): Promise<void> {
    const box = this.resultBox()?.nativeElement;
    if (!box) return void this.copyAll();
    const selected = box.value.slice(box.selectionStart, box.selectionEnd).trim();
    if (!selected) return void this.copyAll();
    const copied = await copyText(selected);
    this.toast.show(copied ? 'toast.copied' : 'toast.copyFailed', { tone: copied ? 'success' : 'error' });
  }

  protected saveResult(): void {
    const saved = saveText(this.i18n.t('smart.ocr.title'), this.text());
    this.toast.show(saved ? 'toast.textSaved' : 'toast.saveFailed', {
      tone: saved ? 'success' : 'error',
    });
  }

  protected async exportTxt(): Promise<void> {
    const result = await exportTextFile('HD-Status-Saver-ocr.txt', this.text());
    this.toast.show(result === 'unavailable' ? 'toast.shareUnavailable' : 'toast.textExported', {
      tone: result === 'unavailable' ? 'error' : 'success',
    });
  }

  protected async share(): Promise<void> {
    await this.exportTxt();
  }

  protected clear(): void {
    this.text.set('');
    this.script.set('unknown');
  }
}
