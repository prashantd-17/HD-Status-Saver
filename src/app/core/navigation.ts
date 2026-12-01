import type { IconName } from '../shared/icons';
import type { TranslationKey } from '../i18n/translations/en';

export interface NavItem {
  readonly key: TranslationKey;
  readonly route: string;
  readonly icon: IconName;
  readonly matchPrefixes: readonly string[];
}

/** The five primary destinations. Order is shared by bottom nav, rail and sidebar. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'nav.home', route: '/home', icon: 'home', matchPrefixes: ['/home'] },
  { key: 'nav.statuses', route: '/statuses', icon: 'statuses', matchPrefixes: ['/statuses'] },
  { key: 'nav.create', route: '/create', icon: 'create', matchPrefixes: ['/create'] },
  { key: 'nav.library', route: '/library', icon: 'library', matchPrefixes: ['/library'] },
  { key: 'nav.tools', route: '/tools', icon: 'tools', matchPrefixes: ['/tools'] },
];
