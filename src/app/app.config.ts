import {
  ApplicationConfig,
  ErrorHandler,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { GlobalErrorHandler } from './core/diagnostics/global-error-handler';
import { MEDIA_ENGINE_PROVIDER } from './core/engine/media-engine';
import { STUDIO_ENGINE_PROVIDER } from './core/studio/studio-engine';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Failures are recorded on-device and swallowed: a broken action must not take the
    // whole shell down, and nothing is ever reported off the device.
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    // Ionic is used for the application shell primitives (app container, modal-driven
    // bottom sheets and dialogs). Material mode is forced so Android, iOS and the web
    // all share the exact same interaction model — a single, predictable product.
    provideIonicAngular({ mode: 'md', animated: true, rippleEffect: false }),
    // Native status engine on Android, demo engine in a browser. Everything above this
    // provider is platform-agnostic.
    MEDIA_ENGINE_PROVIDER,
    // Creative Studio: native codecs and MediaStore on Android, canvas + IndexedDB on web.
    STUDIO_ENGINE_PROVIDER,
  ],
};
