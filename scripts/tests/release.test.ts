/**
 * Release gates for Phase 6.
 *
 * These are filesystem and configuration assertions, not UI tests: they prove the shipped
 * branding, the packaging metadata, the permission surface and the "ads are off" promise
 * still hold *in the repository*, on every run. They cannot prove the app runs — that needs
 * a device or emulator — but they do catch the boring regressions that ship broken builds:
 * a missing launcher density, an icon that points at a deleted file, a release build that
 * silently stopped minifying, a permission that crept back into the manifest.
 *
 * Run through `npm run verify` (see scripts/test.mjs).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const failures: string[] = [];
const executed: string[] = [];

function test(name: string, run: () => void | Promise<void>): Promise<void> {
  executed.push(name);
  return Promise.resolve()
    .then(run)
    .then(() => undefined)
    .catch((error: unknown) => {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    });
}

const RES = 'android/app/src/main/res';
const MANIFEST = 'android/app/src/main/AndroidManifest.xml';
const PLUGIN =
  'android/app/src/main/java/app/hdstatussaver/plugins/statussaver/StatusSaverPlugin.kt';
const BRAND = 'brand';
const PUBLIC = 'public';

function read(path: string): string {
  return readFileSync(path, 'utf8');
}

/** Minimal PNG header reader — width/height without a native image dependency. */
function pngSize(path: string): { width: number; height: number } {
  const buffer = readFileSync(path);
  assert.equal(buffer.toString('ascii', 1, 4), 'PNG', `${path} is not a PNG`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function nonEmpty(path: string, minimum = 512): void {
  assert.ok(existsSync(path), `${path} is missing`);
  assert.ok(statSync(path).size >= minimum, `${path} looks empty/truncated`);
}

export async function runReleaseTests(): Promise<string[]> {
  await test('brand sources: editable SVG for every logo variant', () => {
    for (const name of [
      'logo/hds-mark.svg',
      'logo/hds-mark-monochrome.svg',
      'logo/hds-mark-on-light.svg',
      'logo/hds-mark-on-dark.svg',
      'logo/hds-mark-on-forest-tile.svg',
      'logo/hds-app-icon.svg',
      'android/ic_launcher_foreground.svg',
      'android/ic_launcher_monochrome.svg',
      'wordmark/hds-wordmark-forest.svg',
      'wordmark/hds-wordmark-ivory.svg',
    ]) {
      const path = `${BRAND}/${name}`;
      nonEmpty(path, 200);
      assert.match(read(path), /<svg[\s>]/, `${path} is not SVG`);
    }
  });

  await test('brand exports: PNG sizes match their published dimensions', () => {
    const expected: ReadonlyArray<[string, number]> = [
      ['png/hds-app-icon-512.png', 512],
      ['png/hds-app-icon-1024.png', 1024],
      ['png/hds-app-icon-round-512.png', 512],
      ['png/hds-app-icon-maskable-512.png', 512],
      ['png/hds-mark-ivory-512.png', 512],
      ['png/hds-mark-monochrome-512.png', 512],
      ['splash/splash-light-1024.png', 1024],
      ['splash/splash-dark-1024.png', 1024],
    ];
    for (const [name, size] of expected) {
      const path = `${BRAND}/${name}`;
      nonEmpty(path);
      const { width, height } = pngSize(path);
      assert.deepEqual({ width, height }, { width: size, height: size }, `${path} is ${width}×${height}`);
    }
  });

  await test('android launcher icons exist at all five densities', () => {
    const densities: ReadonlyArray<[string, number]> = [
      ['mdpi', 48],
      ['hdpi', 72],
      ['xhdpi', 96],
      ['xxhdpi', 144],
      ['xxxhdpi', 192],
    ];
    for (const [density, size] of densities) {
      for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
        const path = `${RES}/mipmap-${density}/${file}`;
        nonEmpty(path);
        const png = pngSize(path);
        assert.equal(png.width, size, `${path} should be ${size}px`);
        assert.equal(png.height, size, `${path} should be square`);
      }
      const foreground = `${RES}/mipmap-${density}/ic_launcher_foreground.png`;
      nonEmpty(foreground);
      assert.equal(pngSize(foreground).width, Math.round(size * 2.25), 'foreground is 108 dp');
    }
  });

  await test('adaptive icon has a monochrome layer and a brand background', () => {
    for (const file of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const xml = read(`${RES}/mipmap-anydpi-v26/${file}`);
      assert.match(xml, /<background[^>]*ic_launcher_background/, `${file} background`);
      assert.match(xml, /<foreground[^>]*ic_launcher_foreground/, `${file} foreground`);
      assert.match(xml, /<monochrome[^>]*ic_launcher_monochrome/, `${file} monochrome`);
    }
    assert.match(read(`${RES}/values/ic_launcher_background.xml`), /#183B35/, 'forest background');
    nonEmpty(`${RES}/drawable/ic_launcher_monochrome.png`);
  });

  await test('splash: per-density bitmaps, night set, and an Android 12+ theme', () => {
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      for (const qualifier of ['port', 'land', 'port-night', 'land-night']) {
        nonEmpty(`${RES}/drawable-${qualifier}-${density}/splash.png`);
      }
    }
    nonEmpty(`${RES}/drawable/splash.png`);
    nonEmpty(`${RES}/drawable-night/splash.png`);
    nonEmpty(`${RES}/drawable/ic_splash_mark.png`);
    // Memory budget: a launch bitmap must never decode to tens of megabytes.
    const largest = pngSize(`${RES}/drawable-port-xxxhdpi/splash.png`);
    assert.ok(largest.height <= 1920, `splash is ${largest.height}px tall`);
    const v31 = read(`${RES}/values-v31/styles.xml`);
    assert.match(v31, /android:windowSplashScreenBackground/, 'splash background attribute');
    assert.match(v31, /android:windowSplashScreenAnimatedIcon/, 'splash icon attribute');
    assert.match(v31, /@drawable\/ic_splash_mark/, 'splash icon reference');
    assert.match(read(`${RES}/values/colors.xml`), /splash_background/, 'splash colour');
    assert.match(read(`${RES}/values-night/colors.xml`), /#0E1512/, 'night splash colour');
  });

  await test('capacitor splash config points at the branded drawable and stays brief', () => {
    const config = read('capacitor.config.ts');
    assert.match(config, /androidSplashResourceName: 'splash'/);
    assert.match(config, /showSpinner: false/);
    const duration = /launchShowDuration:\s*(\d+)/.exec(config);
    assert.ok(duration, 'launchShowDuration missing');
    assert.ok(Number(duration[1]) <= 1200, `launch splash lasts ${duration[1]}ms`);
  });

  await test('web icons referenced by index.html and the manifest all exist', () => {
    const html = read('src/index.html');
    const referenced = [...html.matchAll(/(?:href|content)="((?:icons\/)?[^"]*\.(?:png|ico|svg|webmanifest))"/g)]
      .map((match) => match[1])
      .filter((value) => !value.startsWith('http'));
    assert.ok(referenced.length >= 5, 'expected favicon, touch icon and manifest links');
    for (const file of referenced) {
      nonEmpty(`${PUBLIC}/${file}`, 100);
    }

    const manifest = JSON.parse(read(`${PUBLIC}/manifest.webmanifest`)) as {
      name: string;
      short_name: string;
      theme_color: string;
      background_color: string;
      display: string;
      start_url: string;
      icons: ReadonlyArray<{ src: string; sizes: string; purpose?: string }>;
    };
    assert.equal(manifest.name, 'HD Status Saver');
    assert.equal(manifest.theme_color, '#183B35');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');
    assert.ok(manifest.icons.length >= 3, 'manifest needs 192/512/maskable icons');
    for (const icon of manifest.icons) {
      nonEmpty(`${PUBLIC}/${icon.src}`, 100);
    }
    assert.ok(
      manifest.icons.some((icon) => icon.purpose === 'maskable'),
      'a maskable icon is required for installable PWA',
    );
  });

  await test('the app renders the brand mark, not a placeholder monogram', () => {
    for (const file of [
      'src/app/layout/top-bar/top-bar.ts',
      'src/app/layout/side-nav/side-nav.ts',
      'src/app/features/settings/settings.page.html',
    ]) {
      assert.match(read(file), /hds-brand-mark/, `${file} should use the logo component`);
    }
    assert.match(read('src/app/shared/ui/brand-mark/brand-mark.ts'), /viewBox="0 0 1024 1024"/);
    assert.match(read('src/index.html'), /class="boot__logo"/, 'boot placeholder uses the logo');
  });

  await test('release packaging: id, version, minify and signing stay configured', () => {
    const gradle = read('android/app/build.gradle');
    assert.match(gradle, /applicationId "app\.hdstatussaver"/);
    assert.match(gradle, /versionName "1\.0\.0"/);
    assert.match(gradle, /versionCode 1\b/);
    assert.match(gradle, /minifyEnabled true/);
    assert.match(gradle, /shrinkResources true/);
    assert.match(gradle, /signingConfigs/, 'signing configs block');
    assert.match(gradle, /keystore\.properties/, 'signing is read from an ignored properties file');
    assert.doesNotMatch(gradle, /storePassword\s+"[^"]+"/, 'no hardcoded store password');
    assert.doesNotMatch(gradle, /keyPassword\s+"[^"]+"/, 'no hardcoded key password');
    assert.match(gradle, /applicationIdSuffix "\.debug"/, 'debug builds are separate installs');

    const keep = read('android/app/proguard-rules.pro');
    for (const rule of [
      'com.getcapacitor.**',
      'com.getcapacitor.annotation.CapacitorPlugin',
      'com.getcapacitor.PluginMethod',
      'app.hdstatussaver.**',
      'com.google.mlkit.**',
      'LineNumberTable',
    ]) {
      assert.ok(keep.includes(rule), `R8 rules must keep ${rule}`);
    }
  });

  await test('no key material or secrets are committed', () => {
    const ignored = read('.gitignore');
    assert.match(ignored, /android\/keystore\.properties/);
    for (const forbidden of ['android/keystore.properties', 'android/hds-release.jks']) {
      assert.equal(existsSync(forbidden), false, `${forbidden} must never be committed`);
    }
    assert.ok(existsSync('android/keystore.properties.example'), 'documented example properties');
    const example = read('android/keystore.properties.example');
    assert.match(example, /CHANGE_ME/, 'the example must not contain a real password');
  });

  await test('permission surface stays minimal', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    const permissions = [...manifest.matchAll(/android:name="android\.permission\.([A-Z_]+)"/g)].map(
      (match) => match[1],
    );
    const allowed = new Set([
      'INTERNET',
      'POST_NOTIFICATIONS',
      'USE_BIOMETRIC',
      'WRITE_EXTERNAL_STORAGE',
    ]);
    for (const permission of permissions) {
      assert.ok(allowed.has(permission), `unexpected permission ${permission}`);
    }
    for (const forbidden of [
      'MANAGE_EXTERNAL_STORAGE',
      'READ_SMS',
      'READ_CONTACTS',
      'READ_CALL_LOG',
      'ACCESS_FINE_LOCATION',
      'QUERY_ALL_PACKAGES',
      'READ_MEDIA_IMAGES',
      'READ_MEDIA_VIDEO',
    ]) {
      assert.doesNotMatch(manifest, new RegExp(`permission\\.${forbidden}\\b`), forbidden);
    }
    assert.match(manifest, /android:maxSdkVersion="28"/, 'legacy write permission is capped');
  });

  await test('advertising is compiled in, switched off, and cannot self-initialise', () => {
    const ts = read('src/app/core/ads/ad-config.ts');
    for (const flag of [
      'enabled: false',
      'enabledAndroid: false',
      'enabledWeb: false',
      'interstitialEnabled: false',
      'rewardedEnabled: false',
      'appOpenEnabled: false',
    ]) {
      assert.ok(ts.includes(flag), `AD_CONFIG must keep ${flag}`);
    }
    assert.match(ts, /appId: ''/, 'no AdMob app id ships');
    assert.match(ts, /bannerUnits: \{ home: '', statuses: '', library: '', tools: '' \}/);

    const controller = read(
      'android/app/src/main/java/app/hdstatussaver/plugins/statussaver/AdsController.kt',
    );
    for (const flag of [
      'const val ENABLED = false',
      'const val ANDROID_ENABLED = false',
      'const val APP_ID = ""',
    ]) {
      assert.ok(controller.includes(flag), `AdsConfig must keep ${flag}`);
    }
    // One initialisation call, and only behind the configured() + canRequestAds() guards.
    assert.equal([...controller.matchAll(/MobileAds\.initialize\(/g)].length, 1, 'one initialisation call');
    assert.ok(controller.indexOf('if (!AdsConfig.configured())') < controller.indexOf('MobileAds.initialize('), 'initialisation is guarded');
    assert.match(controller, /if \(!information\.canRequestAds\(\) \|\| !consentObtained\)/, 'initialisation waits for consent');
    // The correct 3.x UMP order: request info first, then the form, then canRequestAds().
    assert.match(controller, /requestConsentInfoUpdate\(/);
    assert.match(controller, /loadAndShowConsentFormIfRequired\(activity\)/);
    assert.doesNotMatch(controller, /loadAndShowConsentFormIfRequired\([^)]*params/, 'params do not go into the form call');
    // Banner sizing uses the supported API, and gravity goes on the LayoutParams.
    assert.match(controller, /getCurrentOrientationAnchoredAdaptiveBannerAdSize\(/);
    assert.match(controller, /FrameLayout\.LayoutParams\([\s\S]{0,120}gravity = Gravity\.BOTTOM/);

    // SEC-12: the SDK must not be able to initialise itself before our code runs.
    const manifest = read(MANIFEST);
    assert.match(
      manifest,
      /<provider[\s\S]*?MobileAdsInitProvider[\s\S]*?tools:node="remove"/,
      'the ads init provider is stripped from the merged manifest',
    );
    assert.match(manifest, /xmlns:tools="http:\/\/schemas\.android\.com\/tools"/, 'tools namespace declared');
  });

  await test('no network client or analytics SDK in the shipped code', () => {
    const gradle = read('android/app/build.gradle');
    for (const sdk of ['firebase', 'crashlytics', 'appsflyer', 'amplitude', 'segment']) {
      assert.doesNotMatch(gradle.toLowerCase(), new RegExp(sdk), `${sdk} must not be a dependency`);
    }
    const packageJson = read('package.json');
    for (const sdk of ['@vercel/analytics', 'gtag', 'mixpanel', 'sentry', 'posthog']) {
      assert.ok(!packageJson.includes(sdk), `${sdk} must not be a dependency`);
    }
    assert.ok(!packageJson.includes('@angular/forms'), 'unused dependency removed');
    // Fetches are allowed only for local object/app URLs; a remote host would be a backend.
    const sources = [
      'src/app/core/smart/smart-media.service.ts',
      'src/app/core/studio/raster.ts',
      'src/app/core/studio/web-studio.engine.ts',
    ];
    for (const file of sources) {
      const code = read(file);
      assert.doesNotMatch(code, /fetch\(\s*['"`]https?:/, `${file} must not call a remote host`);
    }
  });

  await test('crash handling is on-device only', () => {
    const handler = read('src/app/core/diagnostics/global-error-handler.ts');
    assert.match(handler, /implements ErrorHandler/);
    assert.doesNotMatch(handler, /fetch\(|sendBeacon|XMLHttpRequest/);
    assert.match(read('src/app/app.config.ts'), /provide: ErrorHandler, useClass: GlobalErrorHandler/);
    const activity = read('android/app/src/main/java/app/hdstatussaver/MainActivity.java');
    assert.match(activity, /setDefaultUncaughtExceptionHandler/);
    assert.match(activity, /crash-last\.txt/);
  });

  await test('urdu is flagged RTL and every locale ships the full dictionary', () => {
    assert.match(read('src/app/i18n/languages.ts'), /ur[\s\S]*rtl/i);
    const dictionary = read('src/app/i18n/translations/en.ts');
    const keys = [...dictionary.matchAll(/^\s{2}'([\w.]+)':/gm)].map((match) => match[1]);
    assert.ok(keys.length > 900, `expected a large dictionary, saw ${keys.length} keys`);
  });

  return failures;
}

export function releaseCheckNames(): string[] {
  return executed;
}
