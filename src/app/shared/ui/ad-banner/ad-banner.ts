import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, signal, viewChild } from '@angular/core';

import { AdService } from '../../../core/ads/ad.service';
import type { AdPlacement } from '../../../core/ads/ad-config';
import { TranslationService } from '../../../i18n/translation.service';

/**
 * The only banner component in the app.
 *
 * With advertising disabled (the shipped configuration) this renders nothing at all: no
 * frame, no placeholder, no reserved space. When a placement is enabled and configured, the
 * native side mounts the AdView over this element's rectangle — the WebView never loads an
 * ad script, which is why the web build cannot show ads even by mistake.
 */
@Component({
  selector: 'hds-ad-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="ad" #slot role="complementary" [attr.aria-label]="label">
        <span class="ad__label">{{ label }}</span>
      </div>
    }
  `,
  styles: [
    `
      :host { display: block; }
      .ad {
        height: 50px;
        margin-block-start: var(--sp-2);
        display: grid;
        place-items: center;
        border-radius: var(--r-sm);
        background: var(--c-surface-muted);
      }
      .ad__label { font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--c-text-tertiary); }
    `,
  ],
})
export class AdBanner {
  readonly placement = input<AdPlacement | null>(null);

  private readonly ads = inject(AdService);
  private readonly i18n = inject(TranslationService);
  private readonly slot = viewChild<ElementRef<HTMLElement>>('slot');

  protected readonly visible = signal(false);
  protected readonly label = 'Ad';

  constructor() {
    effect(() => {
      const placement = this.placement();
      if (!placement || !this.ads.placementAllowed(placement)) {
        this.visible.set(false);
        return;
      }
      void this.ads.show(placement).then((state) => this.visible.set(state.visible));
    });
  }
}
