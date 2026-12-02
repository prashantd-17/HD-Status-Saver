import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * The HD Status Saver mark, inline so it inherits crisp rendering and theming.
 *
 * Geometry is generated from `brand/build` (svg_source/geometry) — the same numbers that
 * produce the launcher icons, so the product identity cannot drift between the app and
 * the store artwork. Three tones cover every surface we use:
 *
 *  - `tile`      forest tile + ivory mark + sage spark (nav bars, splash, store art)
 *  - `ink`       mark in `currentColor` with a muted spark (on ivory or transparent)
 *  - `monochrome` everything `currentColor` (dark ink, single-colour print)
 */
@Component({
  selector: 'hds-brand-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      class="brand-mark"
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 1024 1024"
      [attr.role]="label() ? 'img' : null"
      [attr.aria-label]="label() || null"
      [attr.aria-hidden]="label() ? null : 'true'"
    >
      @if (tone() === 'tile') {
        <rect width="1024" height="1024" rx="232.0" fill="#183B35" />
      }
      <g transform="translate(512.0 512.0) scale(0.86) translate(-512.0 -512.0)">
        <path d="M 846.30 353.42 A 370.00 370.00 0 1 1 670.58 177.70 L 590.45 257.83 A 266.00 266.00 0 1 0 766.17 433.55 Z" [attr.fill]="ringFill()" />
        <path d="M 452.00 394.00 H 572.00 A 24.00 24.00 0 0 1 596.00 418.00 V 614.00 A 24.00 24.00 0 0 1 572.00 638.00 H 564.00 L 512.00 554.00 L 460.00 638.00 H 452.00 A 24.00 24.00 0 0 1 428.00 614.00 V 418.00 A 24.00 24.00 0 0 1 452.00 394.00 Z" [attr.fill]="ringFill()" />
        <path d="M 736.86 215.14 L 754.54 269.46 L 808.86 287.14 L 754.54 304.82 L 736.86 359.14 L 719.18 304.82 L 664.86 287.14 L 719.18 269.46 Z" [attr.fill]="sparkFill()" [attr.opacity]="sparkOpacity()" />
      </g>
    </svg>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex: 0 0 auto;
        line-height: 0;
      }

      .brand-mark {
        display: block;
      }
    `,
  ],
})
export class BrandMark {
  readonly size = input(32);
  readonly tone = input<'tile' | 'ink' | 'monochrome'>('tile');
  readonly label = input('');

  protected readonly ringFill = computed(() => (this.tone() === 'tile' ? '#F5F5F0' : 'currentColor'));
  protected readonly sparkFill = computed(() => {
    if (this.tone() === 'tile') return '#A9C7AD';
    return 'currentColor';
  });
  protected readonly sparkOpacity = computed(() => (this.tone() === 'ink' ? 0.55 : 1));
}
