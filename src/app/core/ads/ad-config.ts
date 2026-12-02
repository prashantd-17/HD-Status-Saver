/**
 * The single advertising switchboard.
 *
 * ── How to enable ads in a future release ──────────────────────────────────────────────
 * 1. Set `ADS_ENABLED = true` and `ADS_ENABLED_ANDROID = true` (leave the web flag false —
 *    the web companion never carries advertising).
 * 2. Fill `ADMOB_APP_ID` and the four banner unit ids with the values from AdMob.
 * 3. Rebuild the app (`npm run build && npm run cap:sync && ./gradlew assembleDebug`) and
 *    ship an update — the configuration is compiled in, there is no remote config service.
 *
 * ── What stays off, always ────────────────────────────────────────────────────────────
 * Interstitials, rewarded, app-open and native ads have no implementation in this app and
 * no flag turns them on. Only the four banner placements below can ever render.
 */
export type AdPlacement = 'home' | 'statuses' | 'library' | 'tools';

export interface AdConfiguration {
  /** Master switch. `false` means the SDK is never initialised and no request is made. */
  readonly enabled: boolean;
  readonly enabledAndroid: boolean;
  /** Always false: no advertising integration exists in the web build. */
  readonly enabledWeb: boolean;
  /** Not implemented, kept false so the architecture documents the decision. */
  readonly interstitialEnabled: boolean;
  readonly rewardedEnabled: boolean;
  readonly appOpenEnabled: boolean;
  readonly appId: string;
  readonly bannerUnits: Readonly<Record<AdPlacement, string>>;
  /** Banner height cap in dp. Small enough to sit above the bottom navigation. */
  readonly bannerHeightDp: number;
}

export const AD_CONFIG: AdConfiguration = {
  enabled: false,
  enabledAndroid: false,
  enabledWeb: false,
  interstitialEnabled: false,
  rewardedEnabled: false,
  appOpenEnabled: false,
  /**
   * Empty on purpose: no production identifiers exist yet. When this is empty the service
   * refuses to load anything, so the app keeps working with no AdMob account at all.
   */
  appId: '',
  bannerUnits: { home: '', statuses: '', library: '', tools: '' },
  bannerHeightDp: 50,
};

/** Placements that may show a banner. Everything else in the app is ad-free by design. */
export const AD_PLACEMENTS: readonly AdPlacement[] = ['home', 'statuses', 'library', 'tools'];

/** True only when the switch is on, the platform is Android and identifiers are filled in. */
export function isAdConfigurationActive(config: AdConfiguration = AD_CONFIG): boolean {
  if (!config.enabled || !config.enabledAndroid || config.enabledWeb) return false;
  if (!config.appId.trim()) return false;
  return AD_PLACEMENTS.every((placement) => config.bannerUnits[placement].trim().length > 0);
}

export function adUnitFor(placement: AdPlacement, config: AdConfiguration = AD_CONFIG): string | null {
  return isAdConfigurationActive(config) ? config.bannerUnits[placement] : null;
}
