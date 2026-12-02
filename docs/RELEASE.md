# Release guide — HD Status Saver

Everything needed to produce, sign, verify and publish a build. Written for a machine with
a JDK and the Android SDK; this repository's CI-less sandbox has neither, so the artefacts
themselves are produced by whoever runs these commands, **not** by `docs/PHASE-6-REPORT.md`.

- Application ID (release): `app.hdstatussaver`
- Application ID (debug): `app.hdstatussaver.debug`
- Version name / code: `1.0.0` / `1`
- Web bundle: `dist/hd-status-saver/browser`

---

## 1. Prerequisites

| Tool | Version | Why |
| --- | --- | --- |
| Node.js | 22.x | Angular 20 / Capacitor 7 |
| JDK | 21 | `compileOptions` / `kotlinOptions` are set to 21 |
| Android SDK | platform 35, build-tools 35 | `compileSdk 35`, `targetSdk 35`, `minSdk 23` |
| Gradle | via the bundled wrapper (AGP 8.7.2, Kotlin 2.0.21) | do not install a global Gradle |

```bash
npm install            # npm ci fails with EUSAGE on this lockfile — use install
npm run verify         # i18n (11 locales) + unit checks + 15 release gates
npm run build          # production web bundle, budgets enforced
npm run cap:sync       # copies the bundle into android/app/src/main/assets/public
```

## 2. One-time signing setup

The keystore is **never committed**. `.gitignore` excludes `android/keystore.properties`,
`*.jks` and `*.keystore`.

```bash
# 1. Create the keystore (store the passwords in a password manager, not in the repo)
keytool -genkeypair -v -keystore android/hds-release.jks -alias hds \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=HD Status Saver, O=HD Status Saver, C=IN"

# 2. Describe it for Gradle (this file is git-ignored)
cp android/keystore.properties.example android/keystore.properties
$EDITOR android/keystore.properties      # storeFile / storePassword / keyAlias / keyPassword

# 3. Back up both files somewhere durable and offline.
```

`android/app/build.gradle` reads that file at configure time. Without it the release build
is still produced — it is simply unsigned and cannot be uploaded.

> Losing the keystore means you can never update the app under the same listing. Back it up
> before the first upload.

## 3. Build

```bash
cd android

./gradlew clean
./gradlew assembleDebug          # → app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease        # → app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease          # → app/build/outputs/bundle/release/app-release.aab
```

Expected artefacts:

| Artefact | Path | Produced here |
| --- | --- | --- |
| Debug APK | `android/app/build/outputs/apk/debug/app-debug.apk` | No — no JDK/SDK in this environment |
| Release APK | `android/app/build/outputs/apk/release/app-release.apk` | No |
| Release AAB | `android/app/build/outputs/bundle/release/app-release.aab` | No |

## 4. Verify the artefacts

```bash
# Non-empty, valid archives with the expected package/version
ls -l app/build/outputs/apk/release/app-release.apk app/build/outputs/bundle/release/app-release.aab
unzip -l app/build/outputs/apk/release/app-release.apk | head
$ANDROID_HOME/build-tools/35.0.0/aapt2 dump badging app/build/outputs/apk/release/app-release.apk | head
#   package: name='app.hdstatussaver' versionCode='1' versionName='1.0.0'
#   application-icon-…: res/mipmap-…/ic_launcher.png

# Signature (release APK signed with the release key, not the debug key)
$ANDROID_HOME/build-tools/35.0.0/apksigner verify --print-certs \
  app/build/outputs/apk/release/app-release.apk

# AAB sanity: the bundle must contain the module, the launcher icon and the splash
unzip -l app/build/outputs/bundle/release/app-release.aab | grep -E "base/manifest|base/res/mipmap|base/res/drawable"
```

Install and smoke-test:

```bash
adb install -r app/build/outputs/apk/release/app-release.apk
adb shell am start -n app.hdstatussaver/.MainActivity
adb logcat -s Capacitor:V Capacitor/Console:V AndroidRuntime:E
```

## 5. Release configuration as shipped

- `minifyEnabled true` + `shrinkResources true` (R8) with `android/app/proguard-rules.pro`.
  Keep rules cover the Capacitor bridge, `@CapacitorPlugin`/`@PluginMethod` reflection, the
  app plugin (`app.hdstatussaver.**`), the WebView JS interface, ML Kit models, AndroidX
  biometric, and line numbers for readable crash logs.
- `debug` builds get `applicationIdSuffix ".debug"` and `versionNameSuffix "-debug"` so a
  test build can never overwrite a user's library.
- Manifest: `allowBackup="false"` with cloud **and** device-transfer exclusion rules,
  `supportsRtl`, `FileProvider` (`${applicationId}.fileprovider`, cache + files paths only),
  `networkSecurityConfig` refusing cleartext, and **no advertising metadata at all** — the
  SDK is not linked (§7).
- Permissions: `INTERNET`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC`, and
  `WRITE_EXTERNAL_STORAGE` capped at `maxSdkVersion=28`. No `MANAGE_EXTERNAL_STORAGE`, no
  media/storage broad reads, no contacts/SMS/location.

## 6. Versioning

| Where | Field | Value |
| --- | --- | --- |
| `android/app/build.gradle` | `versionName` | `1.0.0` |
| `android/app/build.gradle` | `versionCode` | `1` |
| `src/app/core/constants.ts` | `APP_VERSION` | `1.0.0` |
| `package.json` | `version` | `1.0.0` |

Bump `versionCode` on every upload (Play rejects duplicates) and keep the four values in
step; `npm run verify` fails if the release gates drift (version, id, minify flags).

## 7. Ads: linked, never initialised

`AdsConfig.ENABLED` and `AdsConfig.ANDROID_ENABLED` are `false`, `APP_ID` and the four unit
ids are empty, and `AdsConfig.configured()` gates every SDK entry point in `AdsController`
(consent, initialisation, banner). The web layer keeps its own flags false in `AD_CONFIG`.

The SDK's automatic initialisation provider — `MobileAdsInitProvider`, a `ContentProvider`
that Android runs **before** `Application.onCreate` — is stripped in the manifest with
`tools:node="remove"`. Without that strip it validates the AdMob application id and throws,
which is what closed the app on launch (SEC-12). `aapt2 dump xmltree` on the built APK is
checked in CI and must not list that provider.

The manifest placeholder falls back to Google's published **sample** application id rather
than a blank string, so no build can ship an empty value; `-PadmobAppId=…` overrides it.

If ads are ever enabled: set the flags, fill the ids, remove the provider strip, and test the
consent → initialisation → banner path on a device. Do not flip a flag and ship.

## 8. Web release

```bash
npm run build          # dist/hd-status-saver/browser
```

Deploy that directory to any static host (GitHub Pages, Netlify, Vercel, S3+CDN). It is a
pure SPA:

- Add a rewrite so unknown paths return `index.html` (Angular handles routing):
  `/* → /index.html` (Netlify `_redirects`, Vercel `rewrites`, nginx `try_files`).
- Serve over HTTPS — service-worker/PWA install and the Clipboard API require it.
- No backend, no environment variables, no CORS configuration.
- The demo engine replaces native status access; Android-only features (status scanning,
  MediaStore saving, notifications, biometric lock) are hidden or explained rather than faked.

## 9. Publishing checklist

1. `npm run verify` → i18n 0 errors, unit checks pass, 15 release gates pass.
2. `npm run build` → within budget (≤ 1.6 MB initial, warning at 900 kB).
3. `npm run smoke` → all 34 routes render.
4. Signing keystore backed up; `keystore.properties` present locally only.
5. `./gradlew assembleRelease` + `apksigner verify` → signed with the release key.
6. Install the release APK on a physical device; walk `docs/QA-CHECKLIST.md` (20 items).
7. Play Console: data-safety form (no data collected, no uploads), content rating, target
   API 35, screenshots from the final build, privacy policy URL.
8. Upload the `.aab`, review the pre-launch report, then roll out.

## 10. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `SDK location not found` | set `ANDROID_HOME` or add `sdk.dir` to `android/local.properties` |
| `Unsupported class file major version` | wrong JDK — use 21 |
| `app-release.apk` is unsigned | `android/keystore.properties` missing or `storeFile` path wrong (relative to `android/`) |
| Blank WebView after cap sync | `npm run build` ran after `cap:sync`; re-run `npm run cap:sync` |
| R8 strips a plugin method | add the class to `proguard-rules.pro`; the bridge keeps `@PluginMethod` automatically |
| Splash shows the wrong colour in dark mode | device qualifier picks `drawable-night/`; confirm `values-night/colors.xml` shipped |
