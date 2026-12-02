import { Injectable, computed, inject, signal } from '@angular/core';

import { AD_CONFIG, adUnitFor, isAdConfigurationActive, type AdPlacement } from './ad-config';
import { MEDIA_ENGINE } from '../engine/media-engine';

export interface AdBannerState {
  /** True only when the banner is actually on screen. */
  readonly visible: boolean;
  readonly reason: 'disabled' | 'not-configured' | 'web' | 'denied' | 'failed' | 'shown' | 'idle';
}

/**
 * The only place that knows whether advertising exists.
 *
 * With `AD_CONFIG.enabled === false` (the shipping default) this service never touches the
 * native SDK: no initialisation, no request, no placeholder, no consent prompt. Screens ask
 * `placementAllowed()` and render nothing.
 */
@Injectable({ providedIn: 'root' })
export class AdService {
  private readonly engine = inject(MEDIA_ENGINE);

  private readonly initialised = signal(false);
  private readonly consented = signal(false);
  private readonly states = signal<ReadonlyMap<AdPlacement, AdBannerState>>(new Map());

  readonly configuration = AD_CONFIG;
  /** The one value the UI reads. */
  readonly enabled = computed(() => isAdConfigurationActive(AD_CONFIG) && this.engine.isNative);
  readonly consentObtained = this.consented.asReadonly();

  placementAllowed(placement: AdPlacement): boolean {
    if (!this.enabled()) return false;
    return adUnitFor(placement) !== null;
  }

  stateFor(placement: AdPlacement): AdBannerState {
    if (!this.engine.isNative) return { visible: false, reason: 'web' };
    if (!AD_CONFIG.enabled) return { visible: false, reason: 'disabled' };
    if (!isAdConfigurationActive(AD_CONFIG)) return { visible: false, reason: 'not-configured' };
    return this.states().get(placement) ?? { visible: false, reason: 'idle' };
  }

  /**
   * Called once per session by the first banner that is allowed to exist. Returns false
   * without side effects whenever advertising is disabled.
   */
  async initialize(): Promise<boolean> {
    if (!this.enabled()) return false;
    if (this.initialised()) return true;
    try {
      const consent = await this.engine.requestAdConsent();
      this.consented.set(consent.obtained);
      if (consent.required && !consent.obtained) return false;
      const initialized = await this.engine.initializeAds();
      this.initialised.set(initialized);
      return initialized;
    } catch {
      return false;
    }
  }

  async show(placement: AdPlacement): Promise<AdBannerState> {
    if (!this.placementAllowed(placement)) {
      return this.remember(placement, { visible: false, reason: this.enabled() ? 'not-configured' : 'disabled' });
    }
    if (!(await this.initialize())) {
      return this.remember(placement, { visible: false, reason: 'denied' });
    }
    try {
      const unit = adUnitFor(placement);
      if (!unit) return this.remember(placement, { visible: false, reason: 'not-configured' });
      const result = await this.engine.showAdBanner(placement, unit);
      return this.remember(placement, {
        visible: result.shown,
        reason: result.shown ? 'shown' : 'failed',
      });
    } catch {
      return this.remember(placement, { visible: false, reason: 'failed' });
    }
  }

  async hide(placement: AdPlacement): Promise<void> {
    if (!this.enabled()) return;
    try {
      await this.engine.hideAdBanner();
    } finally {
      this.remember(placement, { visible: false, reason: 'idle' });
    }
  }

  private remember(placement: AdPlacement, state: AdBannerState): AdBannerState {
    this.states.update((current) => new Map(current).set(placement, state));
    return state;
  }
}
