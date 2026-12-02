# Building the APK

The app is an Android application: there is no way around a real toolchain (JDK 21 +
Android SDK 35 + Gradle) to produce an `.apk`. Three paths, in order of convenience.

---

## 1. GitHub Actions (no local setup)

`.github/workflows/android-apk.yml` builds **two** installable APKs on GitHub's runners:

| Artefact | What it is | Installs as |
| --- | --- | --- |
| `hd-status-saver-<sha>-release.apk` | R8-minified, resource-shrunk, **non-debuggable**, signed with a throwaway keystore generated per run. This is the build to judge as a product. | `app.hdstatussaver` |
| `hd-status-saver-<sha>-debug.apk` | Unminified fallback, signed with the runner's debug key. | `app.hdstatussaver.debug` |

They coexist: different application ids, separate data, and the debug build can never touch
a release library. Neither key is the Play upload key, so a build cannot update over one
signed with a different key — uninstall first if the signature changed.

1. **Actions → "Android APK" → Run workflow** (branch: `main` or the branch you want).
2. Wait ~10–15 minutes for the first run (Gradle and the Android dependencies are
   downloaded once; later runs are cached).
3. Open the finished run → **Artifacts → `hd-status-saver-apks`** → download the zip, unzip
   it, and you have both APKs plus `SHA256SUMS.txt`.

Pushing a `v*` tag also attaches the APK to that GitHub Release, which gives you a
direct link to open on the phone: `Releases → v… → Assets → *.apk`.

### Installing on the phone

1. Copy the `.apk` to the device (USB, Drive, `adb install`, or open the release asset
   link directly on the phone).
2. Chrome will warn about installing from an unknown source — that is expected for a
   build that is not from Play. Allow *Install unknown apps* for the app you are
   installing from.
3. The release build installs as **`app.hdstatussaver`**; the debug build as
   **`app.hdstatussaver.debug`** with a `.debug` version suffix, so it can never overwrite
   a real library.
4. Both are signed with throwaway keys generated on the runner, so nothing secret is
   involved — but that also means they cannot be updated in place by a build signed with a
   different key (uninstall and reinstall for that, after exporting anything you want to
   keep).

`adb install -r hd-status-saver-<sha>-release.apk` works too, if you have `adb`.

### If the app closes immediately after opening

It now tells you why. `MainActivity` installs an uncaught-exception handler that writes the
trace (with Android version, manufacturer and model) to app-private storage, and on the next
launch shows it in a dialog with a **Share** button — so a device-only tester can send the
reason without a PC or `adb logcat`. The report never leaves the device unless you share it.

That mechanism exists because of a real failure: the first APK built here closed on launch
because the advertising SDK — linked in but "disabled" — initialises itself before any of our
code runs and throws when the AdMob id is blank (`SEC-12`). The SDK is now removed.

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

## "It fails with errors that were already fixed"

That means the working tree is stale — a folder copied from a zip, an un-pulled clone, or a
detached checkout. Gradle only reports the symptom, at line numbers that no longer exist in
the current sources. `npm run doctor` answers it directly:

```
$ npm run doctor
  commit    a3080e4  Merge pull request #11 …
  working   0 uncommitted change(s)
  AdsController.kt       afd6f56b9c012b11…
  …
verdict: sources are current — `cd android && gradlew.bat assembleDebug` should compile.
```

It checks the exact patterns that appear in a failing log (UMP parameters in the form call,
a trailing lambda against `maxAttempts`, `JSArray.toList()`, the nullable track index, the
unqualified `BANNER_HEIGHT_DP`, the missing `FileOutputStream` import), prints a SHA-256 of
each native source so two machines can be compared, and exits non-zero with the recovery
commands when the tree is stale.

## Verified state (2026-12-02)

`assembleDebug` **and** `assembleRelease` succeed on CI and produce signed APKs. Before that run the
project had never been compiled, and the first compile found **six** defects that static
review had missed — the duplicate `findDownload` from the audit plus: a non-existent UMP
coordinate (`user-messaging-platform:3.0.1`; Google Maven has 3.0.0/3.1.0/3.2.0/4.0.0),
`FileNamePolicy.uniqueName` called with a trailing lambda against an `Int` default, a UMP
consent overload that does not exist, a missing `java.io.FileOutputStream` import,
`JSArray.toList()` with uninferable type arguments, a nullable `Int` audio-track index and
`adsState` calling a nullable controller. All fixed.

Still unexercised: `assembleRelease` (R8 + resource shrinking) and anything that needs a
device or emulator. A green workflow proves it compiles and links; it proves nothing about
behaviour.
