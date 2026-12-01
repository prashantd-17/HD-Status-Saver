import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';
import { loadDictionary } from './app/i18n/dictionaries';
import { INITIAL_LOCALE, resolveInitialLanguage } from './app/i18n/initial-locale';

/**
 * The initial language is resolved and its dictionary loaded *before* Angular boots.
 * That keeps the first paint in the right language (and direction) with no flash, and
 * means the English dictionary is the only one in the initial bundle.
 */
async function bootstrap(): Promise<void> {
  const lang = resolveInitialLanguage();
  const dict = await loadDictionary(lang).catch(() => undefined);

  await bootstrapApplication(App, {
    ...appConfig,
    providers: [
      ...appConfig.providers,
      ...(dict ? [{ provide: INITIAL_LOCALE, useValue: { lang, dict } }] : []),
    ],
  });
}

bootstrap().catch((error) => console.error(error));
