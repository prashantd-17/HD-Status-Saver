/**
 * Support and legal details.
 *
 * Nothing here is invented: the app ships without a support inbox or a website, so the
 * feedback flow composes a message the user can share themselves and the legal pages are
 * written in-app. Fill these in to turn on the direct paths — no code change is required.
 */
export interface SupportConfig {
  /** e.g. 'support@example.com'. Empty = manual copy/share only. */
  readonly email: string;
  /** e.g. 'https://example.com/privacy'. Empty = the bundled policy text is shown. */
  readonly privacyUrl: string;
  readonly termsUrl: string;
  /** Play Store listing. Empty = the app hides the link. */
  readonly storeUrl: string;
  readonly copyrightYear: number;
}

export const SUPPORT_CONFIG: SupportConfig = {
  email: '',
  privacyUrl: '',
  termsUrl: '',
  storeUrl: '',
  copyrightYear: 2025,
};

export const SUPPORT_MAILTO_READY = SUPPORT_CONFIG.email.trim().length > 0;
