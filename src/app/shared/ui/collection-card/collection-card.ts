import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import type { CollectionWithCount, MediaItem } from '../../../core/models/media.model';
import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../icon/app-icon';

/** Collection tile: stacked cover photos, name and item count. */
@Component({
  selector: 'hds-collection-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <button type="button" class="collection" (click)="pressed.emit()">
      <span class="collection__stack">
        @for (cover of covers(); track $index) {
          <img
            class="collection__cover"
            [src]="cover"
            alt=""
            loading="lazy"
            decoding="async"
          />
        }
        @if (!covers().length) {
          <span class="collection__empty"><hds-icon name="folderOpen" [size]="22" /></span>
        }
      </span>
      <span class="collection__name">{{ name() }}</span>
      <span class="collection__count">{{ countLabel() }}</span>
    </button>
  `,
  styleUrl: './collection-card.scss',
})
export class CollectionCard {
  private readonly i18n = inject(TranslationService);

  readonly collection = input.required<CollectionWithCount>();
  readonly items = input<readonly MediaItem[]>([]);

  readonly pressed = output<void>();

  protected readonly name = computed(() => {
    const collection = this.collection();
    return collection.nameKey ? this.i18n.t(collection.nameKey) : (collection.name ?? '');
  });

  protected readonly covers = computed(() => {
    const collection = this.collection();
    const fromItems = this.items()
      .filter((item) => item.collectionIds.includes(collection.id))
      .map((item) => item.src);
    return [collection.coverSrc, ...fromItems.filter((src) => src !== collection.coverSrc)].slice(
      0,
      3,
    );
  });

  protected readonly countLabel = computed(() =>
    this.i18n.t('meta.itemCount', { count: this.collection().count }),
  );
}
