import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { STORAGE_KEYS } from '../../core/constants';
import { StorageService } from '../../core/services/storage.service';
import { TranslationService } from '../../i18n/translation.service';
import type { TranslationKey } from '../../i18n/translations/en';
import { Button } from '../../shared/ui/button/button';
import { AppIcon } from '../../shared/ui/icon/app-icon';
import type { IconName } from '../../shared/icons';

interface Step {
  readonly icon: IconName;
  readonly title: TranslationKey;
  readonly body: TranslationKey;
}

const STEPS: readonly Step[] = [
  { icon: 'statuses', title: 'onboard.localTitle', body: 'onboard.localBody' },
  { icon: 'play', title: 'onboard.whatsappTitle', body: 'onboard.whatsappBody' },
  { icon: 'storage', title: 'onboard.folderTitle', body: 'onboard.folderBody' },
  { icon: 'shield', title: 'onboard.privacyTitle', body: 'onboard.privacyBody' },
  { icon: 'lock', title: 'onboard.permissionsTitle', body: 'onboard.permissionsBody' },
];

/**
 * First-run explanation.
 *
 * Five screens, no permissions requested here: the folder picker is opened from Statuses
 * when the user is ready, which is the only place Android's SAF dialog can be answered.
 */
@Component({
  selector: 'hds-onboarding-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppIcon, Button],
  template: `
    <div class="onboard">
      <header class="onboard__top">
        <span class="onboard__brand">
          <hds-icon name="sparkles" [size]="18" />
          {{ i18n.t('common.appName') }}
        </span>
        <button type="button" class="onboard__skip" (click)="finish('home')">{{ i18n.t('onboard.skip') }}</button>
      </header>

      <div class="onboard__body">
        <span class="onboard__icon"><hds-icon [name]="step().icon" [size]="34" /></span>
        <h1 class="onboard__title">{{ i18n.t(step().title) }}</h1>
        <p class="onboard__text">{{ i18n.t(step().body) }}</p>

        @if (index() === 2) {
          <p class="onboard__note">{{ i18n.t('onboard.folderNote') }}</p>
        }

        <div class="onboard__dots" role="presentation">
          @for (item of steps; track item.title; let i = $index) {
            <span class="dot" [class.is-on]="i === index()"></span>
          }
        </div>
        <span class="onboard__step">{{ i18n.t('onboard.step', { current: index() + 1, total: steps.length }) }}</span>
      </div>

      <footer class="onboard__actions">
        @if (last()) {
          <hds-button variant="primary" [block]="true" icon="check" (pressed)="finish('statuses')">
            {{ i18n.t('onboard.start') }}
          </hds-button>
          <hds-button variant="ghost" [block]="true" (pressed)="finish('home')">{{ i18n.t('onboard.exploreDemo') }}</hds-button>
        } @else {
          <hds-button variant="primary" [block]="true" iconEnd="forward" (pressed)="next()">{{ i18n.t('onboard.next') }}</hds-button>
        }
      </footer>
    </div>
  `,
  styles: [
    `
      :host { display: block; min-height: 100dvh; background: var(--c-surface); }
      .onboard { display: flex; flex-direction: column; min-height: 100dvh; padding: var(--sp-3); gap: var(--sp-3); }
      .onboard__top { display: flex; align-items: center; justify-content: space-between; }
      .onboard__brand { display: inline-flex; align-items: center; gap: var(--sp-1); font-weight: var(--fw-semibold); color: var(--c-text-strong); }
      .onboard__skip { background: transparent; border: 0; color: var(--c-text-secondary); font: inherit; min-height: 44px; padding: 0 var(--sp-2); }
      .onboard__body { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: var(--sp-2); max-width: 32rem; margin-inline: auto; }
      .onboard__icon { width: 64px; height: 64px; display: grid; place-items: center; border-radius: var(--r-md, 18px); background: var(--c-primary-soft); color: var(--c-on-primary-soft); }
      .onboard__title { margin: 0; font-size: var(--fs-xl, 24px); color: var(--c-text-strong); }
      .onboard__text { margin: 0; font-size: var(--fs-md, 16px); color: var(--c-text-secondary); line-height: 1.6; }
      .onboard__note { margin: 0; font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .onboard__dots { display: flex; gap: 6px; margin-block-start: var(--sp-3); }
      .dot { width: 8px; height: 8px; border-radius: 999px; background: var(--c-surface-muted); }
      .dot.is-on { background: var(--c-primary); }
      .onboard__step { font-size: var(--fs-xs); color: var(--c-text-tertiary); }
      .onboard__actions { display: flex; flex-direction: column; gap: var(--sp-2); max-width: 32rem; width: 100%; margin-inline: auto; }
    `,
  ],
})
export class OnboardingPage {
  protected readonly i18n = inject(TranslationService);
  private readonly storage = inject(StorageService);
  private readonly router = inject(Router);

  protected readonly steps = STEPS;
  protected readonly index = signal(0);
  protected readonly step = computed(() => STEPS[this.index()]);
  protected readonly last = computed(() => this.index() === STEPS.length - 1);

  protected next(): void {
    this.index.update((value) => Math.min(STEPS.length - 1, value + 1));
  }

  protected finish(destination: 'home' | 'statuses'): void {
    this.storage.write(STORAGE_KEYS.onboarding, 'done');
    void this.router.navigate([destination === 'home' ? '/home' : '/statuses'], { replaceUrl: true });
  }
}
