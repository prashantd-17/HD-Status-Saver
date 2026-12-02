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
    backgroundColor: '#F5F5F0',
  },
  // The WebView is served from Capacitor's local `https://localhost` origin, never from a
  // remote host and never over cleartext. Stated explicitly so a future edit cannot switch
  // the scheme (or add an allow-list entry) without a reviewer noticing; the Android
  // network-security config refuses cleartext independently.
  server: {
    androidScheme: 'https',
    cleartext: false,
    allowNavigation: [],
  },
  plugins: {
    SplashScreen: {
      // One brand launch surface: @drawable/splash (per density + orientation, with a
      // -night set for dark mode) is the same artwork as brand/splash. Deliberately short
      // and auto-hiding — no fake progress bar, no padded wait.
      launchShowDuration: 500,
      launchAutoHide: true,
      launchFadeOutDuration: 180,
      backgroundColor: '#F5F5F0',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: true,
      splashImmersive: false,
      showSpinner: false,
    },
  },
};

export default config;
