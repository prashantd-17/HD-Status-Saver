import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Loading placeholder with a calm shimmer (disabled under reduced motion). */
@Component({
  selector: 'hds-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span
    class="skeleton"
    [class.skeleton--circle]="circle()"
    [style.inline-size]="width()"
    [style.block-size]="height()"
    [style.border-radius]="radius()"
    aria-hidden="true"
  ></span>`,
  styles: `
    :host {
      display: block;
    }

    .skeleton {
      display: block;
      inline-size: 100%;
      block-size: 12px;
      border-radius: var(--r-xs);
      background: linear-gradient(
        90deg,
        var(--skeleton-base) 0%,
        var(--skeleton-shine) 45%,
        var(--skeleton-base) 90%
      );
      background-size: 220% 100%;
      animation: skeleton-shimmer 1.6s var(--ease-standard) infinite;
    }

    .skeleton--circle {
      border-radius: 50%;
    }

    @keyframes skeleton-shimmer {
      from {
        background-position: 130% 0;
      }
      to {
        background-position: -30% 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .skeleton {
        animation: none;
        background: var(--skeleton-base);
      }
    }
  `,
})
export class Skeleton {
  readonly width = input('100%');
  readonly height = input('12px');
  readonly radius = input('var(--r-xs)');
  readonly circle = input(false);
}
