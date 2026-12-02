# Building the APK

The app is an Android application: there is no way around a real toolchain (JDK 21 +
Android SDK 35 + Gradle) to produce an `.apk`. Three paths, in order of convenience.

---

## 1. GitHub Actions (no local setup)

`.github/workflows/android-apk.yml` builds an installable **debug** APK on GitHub's runners.

1. **Actions → "Android APK" → Run workflow** (branch: `main` or the branch you want).
2. Wait ~10–15 minutes for the first run (Gradle and the Android dependencies are
   downloaded once; later runs are cached).
3. Open the finished run → **Artifacts → `hd-status-saver-debug-apk`** → download the zip,
   unzip it, and you have `hd-status-saver-<sha>-debug.apk` plus its SHA-256.

Pushing a `v*` tag also attaches the APK to that GitHub Release, which gives you a
direct link to open on the phone: `Releases → v… → Assets → *.apk`.

### Installing on the phone

1. Copy the `.apk` to the device (USB, Drive, `adb install`, or open the release asset
   link directly on the phone).
2. Chrome will warn about installing from an unknown source — that is expected for a
   build that is not from Play. Allow *Install unknown apps* for the app you are
   installing from.
3. The debug build installs as **`app.hdstatussaver.debug`** with a `.debug` version
   suffix, so it sits next to any release build and can never overwrite a real library.
   Its icon label is the same; the settings footer shows the version, which ends in
   `-debug`.
4. It is signed with a throwaway debug key generated on the runner, so nothing secret
   is involved — but that also means it cannot be updated in place by a release build
   later (uninstall and reinstall for that, after exporting anything you want to keep).

`adb install -r hd-status-saver-<sha>-debug.apk` works too, if you have `adb`.

### What the workflow checks before it uploads

`tsc --noEmit`, `npm run verify` (translations), `npm run build`, `npx cap sync android`,
`assembleDebug`, then `apksigner verify --print-certs` and `aapt2 dump badging` (package
name, label, SDK levels, permissions) — the last two are printed in the log so the
manifest can be reviewed without installing anything.

---

## 2. Local machine (Android Studio or a terminal)

Requirements: JDK 21, Android SDK with platform 35, Node 22.

```bash
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleDebug          # → app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease          # → app/build/outputs/bundle/release/app-release.aab (unsigned)
```

`android/local.properties` must point at your SDK (`sdk.dir=/path/to/Android/Sdk`);
Android Studio writes it for you. It is git-ignored.

---

## 3. Signed release APK/AAB (Play Store or side-loaded release)

Release signing reads `android/keystore.properties`, which is git-ignored:

```properties
storeFile=upload-keystore.jks
storePassword=…
keyAlias=…
keyPassword=…
```

Create the keystore **once** and back it up (a lost upload key means a lost app
identity):

```bash
keytool -genkeypair -v -keystore android/upload-keystore.jks \
  -alias hdstatussaver -keyalg RSA -keysize 4096 -validity 10000
```

`android/keystore.properties.example` documents the keys. Without the file,
`assembleRelease` still runs but produces an **unsigned** APK that cannot be installed.

To sign in CI instead, add the four values as repository secrets and extend the workflow
with a `keystore.properties`-writing step — deliberately **not** done here, because
committing a signing path before the keystore exists invites someone to paste a password
into the YAML. See `docs/RELEASE.md`.

---

## Known unverified state

Nothing in this repository has ever been compiled by the machine that wrote it (no
JDK/SDK available there). The first CI run is therefore the **first real compile** of the
Kotlin plugin, and it is expected to surface whatever static review could not see — the
security audit already found one build-breaking duplicate function with no compiler
available. If the workflow fails, the failing step and its message are the thing to fix;
that is a normal first-build outcome, not a regression introduced by the APK pipeline.
