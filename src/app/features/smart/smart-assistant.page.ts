import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ToastService } from '../../core/services/toast.service';
import { generateCaptions } from '../../core/smart/caption-engine';
import { generateHashtags, joinTags } from '../../core/smart/hashtag-engine';
import {
  CAPTION_CATEGORIES,
  CAPTION_TONES,
  CATEGORY_LABEL_KEY,
  TONE_LABEL_KEY,
  type CaptionCategory,
  type CaptionTone,
  type CaptionSuggestion,
} from '../../core/smart/smart-types';
import { copyText } from '../../core/smart/smart-text-export';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';

/**
 * Smart status assistant.
 *
 * A four-step guide that reuses the caption engine and the status creator instead of
 * duplicating any editor. It never uploads, never chats with a model and never claims to know
 * what is in the photo — the user picks the purpose.
 */
@Component({
  selector: 'hds-smart-assistant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.assistant.title')" [subtitle]="i18n.t('smart.assistant.desc')" />

      <ol class="smart__steps">
        <li [class.is-done]="!!caption()">{{ i18n.t('smart.assistant.step1') }}</li>
        <li [class.is-done]="!!caption()">{{ i18n.t('smart.assistant.step2') }}</li>
        <li [class.is-done]="!!hashtags()">{{ i18n.t('smart.assistant.step3') }}</li>
        <li>{{ i18n.t('smart.assistant.step4') }}</li>
      </ol>

      <h3 class="smart__heading">{{ i18n.t('smart.assistant.purpose') }}</h3>
      <div class="studio__chips smart__scroll">
        @for (category of categories; track category) {
          <button type="button" class="studio__chip" [class.is-active]="purpose() === category" (click)="purpose.set(category)">
            {{ i18n.t(categoryKey(category)) }}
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

      <label class="smart__field">
        <span>{{ i18n.t('smart.topic') }}</span>
        <input type="text" [value]="topic()" [placeholder]="i18n.t('smart.topicHint')" (input)="topic.set(value($event))" />
      </label>

      <div class="smart__actions">
        <hds-button icon="sparkles" [block]="true" (pressed)="suggest()">{{ i18n.t('smart.assistant.suggest') }}</hds-button>
      </div>

      @if (caption(); as suggestion) {
        <article class="smart__result">
          <p class="smart__resultText">{{ suggestion.text }}</p>
          <div class="smart__resultActions">
            <hds-button variant="ghost" icon="copy" (pressed)="copyCaption(suggestion.text)">{{ i18n.t('common.copy') }}</hds-button>
            <hds-button variant="ghost" icon="refresh" (pressed)="suggest()">{{ i18n.t('smart.generate') }}</hds-button>
          </div>
        </article>
      }

      @if (hashtags(); as tags) {
        <div class="smart__tags">
          @for (tag of tags; track tag) {
            <span class="smart__tagChip">{{ tag }}</span>
          }
        </div>
        <div class="smart__actions">
          <hds-button variant="secondary" icon="copy" [block]="true" (pressed)="copyTags()">
            {{ i18n.t('common.copyAll') }}
          </hds-button>
        </div>
      }

      @if (caption()) {
        <div class="smart__actions">
          <hds-button icon="statusMaker" [block]="true" (pressed)="openStatusCreator()">
            {{ i18n.t('smart.assistant.openCreator') }}
          </hds-button>
          <hds-button variant="ghost" icon="filters" [block]="true" (pressed)="openStudio()">
            {{ i18n.t('smart.assistant.openStudio') }}
          </hds-button>
        </div>
        <p class="smart__note">{{ i18n.t('smart.assistant.studioNote') }}</p>
      } @else {
        <p class="smart__hint">{{ i18n.t('smart.assistant.hint') }}</p>
      }
    </div>
  `,
})
export class SmartAssistantPage {
  protected readonly i18n = inject(TranslationService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly categories = CAPTION_CATEGORIES;
  protected readonly tones = CAPTION_TONES;
  protected readonly purpose = signal<CaptionCategory>('motivation');
  protected readonly toneValue = signal<CaptionTone>('simple');
  protected readonly topic = signal('');
  protected readonly caption = signal<CaptionSuggestion | null>(null);
  protected readonly hashtags = signal<readonly string[]>([]);

  protected readonly stepCount = computed(() => (this.caption() ? 3 : 1));

  protected categoryKey(category: CaptionCategory) {
    return CATEGORY_LABEL_KEY[category];
  }

  protected toneKey(tone: CaptionTone) {
    return TONE_LABEL_KEY[tone];
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected suggest(): void {
    const seed = Date.now();
    const result = generateCaptions({
      category: this.purpose(),
      tone: this.toneValue(),
      length: 'medium',
      topic: this.topic(),
      language: this.i18n.lang(),
      seed,
      count: 1,
    });
    this.caption.set(result.suggestions[0] ?? null);
    this.hashtags.set(
      generateHashtags({
        category: this.purpose(),
        topic: this.topic(),
        language: this.i18n.lang(),
        seed,
        count: 8,
      }).tags,
    );
  }

  protected async copyCaption(text: string): Promise<void> {
    const copied = await copyText(text);
    this.toast.show(copied ? 'toast.copied' : 'toast.copyFailed', { tone: copied ? 'success' : 'error' });
  }

  protected async copyTags(): Promise<void> {
    const copied = await copyText(joinTags(this.hashtags()));
    this.toast.show(copied ? 'toast.copied' : 'toast.copyFailed', {
      tone: copied ? 'success' : 'error',
    });
  }

  /** Opens the status creator with the caption pre-filled — the editor is not duplicated. */
  protected openStatusCreator(): void {
    const text = this.caption()?.text ?? '';
    void this.router.navigate(['/studio/status'], { queryParams: { caption: text } });
  }

  protected openStudio(): void {
    void this.router.navigate(['/studio/photo']);
  }
}
