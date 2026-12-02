import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { ToastService } from '../../core/services/toast.service';
import { generateCaptions, generateDescriptions } from '../../core/smart/caption-engine';
import {
  CAPTION_CATEGORIES,
  CAPTION_LENGTHS,
  CAPTION_TONES,
  CATEGORY_LABEL_KEY,
  LENGTH_LABEL_KEY,
  TONE_LABEL_KEY,
  type CaptionCategory,
  type CaptionLength,
  type CaptionResult,
  type CaptionTone,
} from '../../core/smart/smart-types';
import { copyText, exportTextFile, saveText } from '../../core/smart/smart-text-export';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { IconButton } from '../../shared/ui/icon-button/icon-button';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Segmented } from '../../shared/ui/segmented/segmented';

type ScreenMode = 'captions' | 'description';

/**
 * Caption and description generator.
 *
 * One page, two modes (`route.data.mode`). Generation is local template assembly — the page
 * says so above the results — and locales without a line bank get an explicit notice instead
 * of silently English output.
 */
@Component({
  selector: 'hds-smart-captions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button, IconButton, Segmented],
  template: `
    <div class="page smart">
      <hds-page-header [title]="title()" [subtitle]="subtitle()" />

      <p class="smart__note">{{ i18n.t('smart.templatesNote') }}</p>

      <h3 class="smart__heading">{{ i18n.t('smart.captions.category') }}</h3>
      <div class="studio__chips smart__scroll">
        @for (category of categories; track category) {
          <button type="button" class="studio__chip" [class.is-active]="selected() === category" (click)="selected.set(category)">
            {{ i18n.t(labelFor(category)) }}
          </button>
        }
      </div>

      <h3 class="smart__heading">{{ i18n.t('smart.tone') }}</h3>
      <div class="studio__chips smart__scroll">
        @for (tone of tones; track tone) {
          <button type="button" class="studio__chip" [class.is-active]="toneValue() === tone" (click)="toneValue.set(tone)">
            {{ i18n.t(toneKey(tone)) }}
          </button>
        }
      </div>

      <h3 class="smart__heading">{{ i18n.t('smart.length.label') }}</h3>
      <hds-segmented [options]="lengthOptions()" [(value)]="lengthValue" [label]="i18n.t('smart.length.label')" />

      <label class="smart__field">
        <span>{{ i18n.t('smart.topic') }}</span>
        <input
          type="text"
          [value]="topic()"
          [placeholder]="i18n.t('smart.topicHint')"
          (input)="topic.set(value($event))"
        />
      </label>

      <div class="smart__actions">
        <hds-button icon="sparkles" [block]="true" (pressed)="generate()">{{ i18n.t('smart.generate') }}</hds-button>
      </div>

      @if (result(); as output) {
        @if (output.fellBackToEnglish) {
          <p class="smart__warn">{{ i18n.t('smart.languageFallback') }}</p>
        }
        <div class="smart__results">
          @for (item of output.suggestions; track item.id) {
            <article class="smart__result">
              <p class="smart__resultText">{{ item.text }}</p>
              <div class="smart__resultActions">
                <hds-icon-button icon="copy" variant="ghost" size="sm" [label]="i18n.t('common.copy')" (pressed)="copy(item.text)" />
                <hds-icon-button icon="favorite" variant="ghost" size="sm" [label]="i18n.t('common.saveText')" (pressed)="save(item.text)" />
                <hds-icon-button icon="share" variant="ghost" size="sm" [label]="i18n.t('common.share')" (pressed)="share(item.text)" />
              </div>
            </article>
          }
        </div>
        <div class="smart__actions">
          <hds-button variant="secondary" icon="copy" [block]="true" (pressed)="copyAll()">
            {{ i18n.t('common.copyAll') }}
          </hds-button>
        </div>
      } @else {
        <p class="smart__hint">{{ i18n.t('smart.captions.empty') }}</p>
      }
    </div>
  `,
})
export class SmartCaptionsPage {
  protected readonly i18n = inject(TranslationService);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  /** Set by the router in `route.data.mode` — captions and descriptions share this page. */
  protected readonly mode = signal<ScreenMode>('captions');

  constructor() {
    const mode = this.route.snapshot.data['mode'] as ScreenMode | undefined;
    if (mode) this.mode.set(mode);
  }

  protected readonly categories = CAPTION_CATEGORIES;
  protected readonly tones = CAPTION_TONES;
  protected readonly selected = signal<CaptionCategory>('motivation');
  protected readonly toneValue = signal<CaptionTone>('simple');
  protected readonly lengthValue = signal<CaptionLength>('medium');
  protected readonly topic = signal('');
  protected readonly result = signal<CaptionResult | null>(null);

  protected readonly title = computed(() =>
    this.i18n.t(this.mode() === 'description' ? 'smart.describe.title' : 'smart.captions.title'),
  );
  protected readonly subtitle = computed(() =>
    this.i18n.t(this.mode() === 'description' ? 'smart.describe.desc' : 'smart.captions.desc'),
  );
  protected readonly lengthOptions = computed(() =>
    CAPTION_LENGTHS.map((value) => ({ value, label: this.i18n.t(LENGTH_LABEL_KEY[value]) })),
  );

  protected labelFor(category: CaptionCategory) {
    return CATEGORY_LABEL_KEY[category];
  }

  protected toneKey(tone: CaptionTone) {
    return TONE_LABEL_KEY[tone];
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected generate(): void {
    const request = {
      category: this.selected(),
      tone: this.toneValue(),
      length: this.lengthValue(),
      topic: this.topic(),
      language: this.i18n.lang(),
      seed: Date.now(),
      count: 4,
    };
    this.result.set(this.mode() === 'description' ? generateDescriptions(request) : generateCaptions(request));
  }

  protected async copy(text: string): Promise<void> {
    const copied = await copyText(text);
    this.toast.show(copied ? 'toast.copied' : 'toast.copyFailed', { tone: copied ? 'success' : 'error' });
  }

  protected copyAll(): void {
    const output = this.result();
    if (!output) return;
    void this.copy(output.suggestions.map((item) => item.text).join('\n\n'));
  }

  protected save(text: string): void {
    const title = this.i18n.t(
      this.mode() === 'description' ? 'smart.describe.title' : 'smart.captions.title',
    );
    const saved = saveText(title, text);
    this.toast.show(saved ? 'toast.textSaved' : 'toast.saveFailed', {
      tone: saved ? 'success' : 'error',
    });
  }

  protected async share(text: string): Promise<void> {
    const result = await exportTextFile('HD-Status-Saver-caption.txt', text);
    this.toast.show(result === 'unavailable' ? 'toast.shareUnavailable' : 'toast.textExported', {
      tone: result === 'unavailable' ? 'error' : 'success',
    });
  }
}
