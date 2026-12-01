import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import type { MediaItem } from '../../../core/models/media.model';
import { TranslationService } from '../../../i18n/translation.service';
import { AppIcon } from '../icon/app-icon';

/**
 * Media thumbnail with an explicit selection affordance.
 *
 * The select control is a sibling of the open button (never nested) so keyboard and
 * screen-reader users get two distinct, correctly labelled actions.
 */
@Component({
  selector: 'hds-media-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon],
  template: `
    <div class="tile" [class.is-selected]="selected()" [class.is-busy]="progress() > 0">
      <button
        type="button"
        class="tile__open"
        [attr.aria-label]="openLabel()"
        (click)="open.emit()"
      >
        @if (item().src) {
          <img
            class="tile__img"
            [src]="item().src"
            alt=""
            loading="lazy"
            decoding="async"
            [attr.width]="item().width || null"
            [attr.height]="item().height || null"
          />
        } @else {
          <span class="tile__placeholder">
            <hds-icon [name]="item().kind === 'video' ? 'video' : 'image'" [size]="22" />
          </span>
        }
        <span class="tile__shade" aria-hidden="true"></span>

        @if (item().kind === 'video') {
          <span class="tile__duration">
            <hds-icon name="play" [size]="11" [strokeWidth]="2.6" />
            <span>{{ durationLabel() }}</span>
          </span>
        }

        @if (favourite()) {
          <span class="tile__favourite" aria-hidden="true">
            <hds-icon name="favorite" [size]="12" [strokeWidth]="2.4" />
          </span>
        }

        @if (saved() && !selectionMode()) {
          <span class="tile__saved" aria-hidden="true">
            <hds-icon name="check" [size]="11" [strokeWidth]="2.8" />
          </span>
        }

        @if (progress() > 0) {
          <span class="tile__progress">
            <span class="tile__progress-bar" [style.inline-size.%]="progress()"></span>
          </span>
        }
      </button>

      <button
        type="button"
        class="tile__select"
        [attr.aria-pressed]="selected()"
        [attr.aria-label]="selectLabel()"
        (click)="select.emit()"
      >
        <span class="tile__selectDot" [class.is-on]="selected()">
          @if (selected()) {
            <hds-icon name="check" [size]="14" [strokeWidth]="3" />
          }
        </span>
      </button>
    </div>
  `,
  styleUrl: './media-tile.scss',
})
export class MediaTile {
  private readonly i18n = inject(TranslationService);

  readonly item = input.required<MediaItem>();
  readonly selected = input(false);
  readonly selectionMode = input(false);
  readonly saved = input(false);
  readonly favourite = input(false);
  /** 0–100 while a save is running. */
  readonly progress = input(0);

  readonly open = output<void>();
  readonly select = output<void>();

  protected readonly durationLabel = computed(() => {
    const seconds = this.item().durationSec ?? 0;
    return this.i18n.formatDuration(seconds);
  });

  protected readonly openLabel = computed(() => {
    const item = this.item();
    if (item.kind === 'video') {
      return this.i18n.t('a11y.videoDuration', { duration: this.durationLabel() });
    }
    return `${this.i18n.t('a11y.openMedia')} · ${this.i18n.t('meta.image')}`;
  });

  protected readonly selectLabel = computed(() =>
    this.selected() ? this.i18n.t('a11y.selected') : this.i18n.t('a11y.toggleSelect'),
  );
}
