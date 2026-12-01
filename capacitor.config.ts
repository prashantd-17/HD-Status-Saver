import { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor shell for the Android release.
 *
 * Phase 1 only defines the container: the web build is loaded into the WebView so the
 * identical codebase powers the Play Store app and the responsive web app. Native
 * plugins (media store access, permissions, file system) arrive in Phase 2 and will be
 * added here together with their platform services in `src/app/platform`.
 */
const config: CapacitorConfig = {
  appId: 'app.hdstatussaver',
  appName: 'HD Status Saver',
  webDir: 'dist/hd-status-saver/browser',
  android: {
    allowMixedContent: false,
    backgroundColor: '#F4F4EF',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#F4F4EF',
      showSpinner: false,
    },
  },
};

export default config;
