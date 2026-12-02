import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ToastService } from '../../core/services/toast.service';
import { generateHashtags, joinTags } from '../../core/smart/hashtag-engine';
import {
  CAPTION_CATEGORIES,
  CATEGORY_LABEL_KEY,
  type CaptionCategory,
  type HashtagResult,
} from '../../core/smart/smart-types';
import { copyText, saveText } from '../../core/smart/smart-text-export';
import { TranslationService } from '../../i18n/translation.service';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';

/**
 * Hashtag suggestions from bundled data.
 *
 * Explicitly *not* trending data: no social API, no scraping, no "live" claim anywhere in the
 * copy or the code.
 */
@Component({
  selector: 'hds-smart-hashtags',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Button],
  template: `
    <div class="page smart">
      <hds-page-header [title]="i18n.t('smart.hashtags.title')" [subtitle]="i18n.t('smart.hashtags.desc')" />

      <p class="smart__note">{{ i18n.t('smart.hashtags.notTrending') }}</p>

      <h3 class="smart__heading">{{ i18n.t('smart.captions.category') }}</h3>
      <div class="studio__chips smart__scroll">
        @for (category of categories; track category) {
          <button type="button" class="studio__chip" [class.is-active]="selected() === category" (click)="selected.set(category)">
            {{ i18n.t(categoryKey(category)) }}
          </button>
        }
      </div>

      <label class="smart__field">
        <span>{{ i18n.t('smart.topic') }}</span>
        <input type="text" [value]="topic()" [placeholder]="i18n.t('smart.topicHint')" (input)="topic.set(value($event))" />
      </label>

      <div class="smart__actions">
        <hds-button icon="hashtag" [block]="true" (pressed)="generate()">{{ i18n.t('smart.generate') }}</hds-button>
      </div>

      @if (result(); as output) {
        @if (output.fellBackToEnglish) {
          <p class="smart__warn">{{ i18n.t('smart.languageFallback') }}</p>
        }
        <div class="smart__tags">
          @for (tag of output.tags; track tag) {
            <button type="button" class="smart__tagChip" (click)="copy(tag)">{{ tag }}</button>
          }
        </div>
        <div class="smart__actions">
          <hds-button variant="secondary" icon="copy" [block]="true" (pressed)="copyAll()">
            {{ i18n.t('common.copyAll') }}
          </hds-button>
          <hds-button variant="ghost" icon="favorite" [block]="true" (pressed)="saveSet()">
            {{ i18n.t('smart.hashtags.saveSet') }}
          </hds-button>
        </div>
      } @else {
        <p class="smart__hint">{{ i18n.t('smart.hashtags.empty') }}</p>
      }
    </div>
  `,
})
export class SmartHashtagsPage {
  protected readonly i18n = inject(TranslationService);
  private readonly toast = inject(ToastService);

  protected readonly categories = CAPTION_CATEGORIES;
  protected readonly selected = signal<CaptionCategory>('travel');
  protected readonly topic = signal('');
  protected readonly result = signal<HashtagResult | null>(null);

  protected categoryKey(category: CaptionCategory) {
    return CATEGORY_LABEL_KEY[category];
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected generate(): void {
    this.result.set(
      generateHashtags({
        category: this.selected(),
        topic: this.topic(),
        language: this.i18n.lang(),
        seed: Date.now(),
        count: 12,
      }),
    );
  }

  protected async copy(tag: string): Promise<void> {
    const copied = await copyText(tag);
    this.toast.show(copied ? 'toast.copied' : 'toast.copyFailed', { tone: copied ? 'success' : 'error' });
  }

  protected copyAll(): void {
    const output = this.result();
    if (output) void this.copy(joinTags(output.tags));
  }

  protected saveSet(): void {
    const output = this.result();
    if (!output) return;
    const saved = saveText(this.i18n.t('smart.hashtags.title'), joinTags(output.tags));
    this.toast.show(saved ? 'toast.textSaved' : 'toast.saveFailed', {
      tone: saved ? 'success' : 'error',
    });
  }
}
