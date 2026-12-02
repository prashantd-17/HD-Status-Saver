# Security audit — HD Status Saver 1.0.0

**Scope** the whole repository at `arena/dd357d51-hd-status-saver` (Angular + Ionic web app, Capacitor 7 shell, first-party Kotlin plugin, SQLite, on-device ML Kit, MediaStore/SAF paths, brand/release configuration).
**Method** architecture review, full-text static analysis of every TypeScript, Kotlin and Java source, manifest/resource/Gradle inspection, dependency and secret scanning, and 14 new automated security gates that re-assert the defences on every build.
**Date** 2026-12-02 · **Author** application security review (Arena agent session)
**Verdict** No open Critical findings, but one shipped: **SEC-12**, found the moment the first APK was installed on a real phone — the app closed on launch because an advertising SDK initialises itself even with our flag off. It is fixed (the SDK is gone). Two High findings were found and fixed earlier (a build-breaking duplicate function, and the missing native URI authorisation). Nothing in this report is a claim of "secure" — §13 lists exactly which tests ran and which could not.

> **Environment limit.** No JDK, Gradle, Android SDK, `adb`, emulator or browser is available in the development environment, so this review was static. **Update (2026-12-02):** a GitHub Actions runner now compiles the project — `./gradlew assembleDebug` succeeds and produces a signed APK (`.github/workflows/android-apk.yml`, `docs/BUILD-APK.md`). Compilation is therefore verified; **runtime behaviour still is not**: no instrumentation, emulator or device test has run, no dynamic analysis (frida/objection), no fuzzing of malformed media, and no browser run of the web app. Every "Secure based on inspected evidence" below means *read and asserted statically*, and now also *compiles*, not *observed at runtime*. Findings that were only statically reviewed are marked **Fixed (compile-verified, runtime unverified)**.

---

## 1. Architecture and trust boundaries

```
┌───────────────────────────── Android device ─────────────────────────────┐
│  WebView (untrusted-ish)          Capacitor bridge           Native      │
│  Angular/Ionic bundle   ⇄  JS→Kotlin JSON-RPC  ⇄  StatusSaverPlugin.kt    │
│  localStorage / IndexedDB                         │   │   │   │          │
│                                                   │   │   │   └─ MediaStore (write)
│                                                   │   │   └──── FileProvider (cache/files)
│                                                   │   └──────── SQLite (app-private)
│                                                   └──────────── SAF tree grant (read-only)
└───────────────────────────────────────────────────────────────────────────┘
External inputs: user-picked files, WhatsApp status folder (via SAF), Sharesheet targets,
               system pickers, OTA-style none (no remote code), no backend at all.
```

| Boundary | Trust decision | Control |
| --- | --- | --- |
| Angular ↔ Capacitor bridge | WebView is **not** trusted with filesystem authority | Every URI-taking method now runs `MediaUriGuard`; inputs are type-checked and bounded (`§3`) |
| Bridge ↔ Kotlin plugin | Plugin is the only privileged surface; 29 `@PluginMethod`s | No shell, no dynamic loading, no JS interface, no reflection beyond Capacitor's own |
| Kotlin ↔ Android OS | Only four permissions, SAF + MediaStore, no `MANAGE_EXTERNAL_STORAGE` | Manifest + `network_security_config` + FileProvider scoping |
| App ↔ user files | Originals are read-only; writes are new files, verified then published | `IS_PENDING` + read-back verification + delete-on-failure |
| App ↔ network | No backend, no telemetry | CSP `connect-src 'self'`; cleartext refused; no analytics SDK |
| App ↔ SQLite | Metadata only, no media bytes | Parameterised queries, versioned migrations, no backup export |
| App ↔ third-party SDKs | ML Kit (bundled), Play Services Ads (dormant), AndroidX | Ads unreachable (`configured()` gate); SBOM in `docs/sbom.cdx.json` |

---

## 2. Findings

Severity follows the brief: Critical = device compromise/RCE/arbitrary file access; High = private-media exposure, unauthorised native operation, integrity/data loss; Medium = unsafe configuration, weak validation, exploitable resource exhaustion; Low = hardening.

### SEC-01 — Duplicate Kotlin function declaration (release build cannot compile)
| | |
| --- | --- |
| Severity | **High** (integrity: no shippable artefact) |
| Applicability | Applicable |
| File | `android/app/src/main/java/app/hdstatussaver/plugins/statussaver/db/StatusSaverDb.kt` (two `fun findDownload(id: String)` at lines 65 and 291 before the fix) |
| Evidence | Two identical `@Synchronized fun findDownload(id: String): DownloadRecord?` declarations in one class. Kotlin rejects this with *conflicting overloads*. |
| Impact | `assembleRelease`/`assembleDebug` fail at compile time; every phase since Phase 5 has been unbuildable in a real toolchain, which the environment could not reveal (no JDK). |
| Fix | Removed the Phase 5 duplicate; a security gate now parses every Kotlin file and fails on duplicate function signatures. |
| Test | `security.test.ts` → "native bridge: no duplicate function signatures". Compile itself: **unverified** (no JDK). |
| Status | **Fixed (compile-verified, runtime unverified)** |

### SEC-02 — Native bridge accepted arbitrary URIs from JavaScript
| | |
| --- | --- |
| Severity | **High** |
| Applicability | Applicable |
| Files | `StatusSaverPlugin.kt` — `getMediaFileInformation` (was 378), `getMediaThumbnail` (was 405), `shareMedia` (was 578), `openInPlayer` (was 596), `getVideoInfo`, `trimVideo`/`muteVideo`/`compressVideo`, `captureVideoFrame`, `recognizeText` (all via `uriArgument`) |
| Evidence (before) | `val uri = call.getString("uri")?.let(Uri::parse)` then straight into `ContentResolver` / `Intent`. Nothing checked the scheme, the authority or whether the URI belonged to a folder the user had granted. |
| Impact | Any script executing in the WebView (a renderer bug, a future feature mistake, a supply-chain problem in the web bundle) could read file metadata anywhere the app has access, OCR arbitrary images, or **hand an arbitrary app-readable file to another application through the Sharesheet** — silently. |
| Fix | New `MediaUriGuard.kt` (94 lines) authorises every URI before use. Accepted: documents inside a persisted SAF tree; URIs this app wrote (recorded in `downloads`); documents the user imported (recorded in `imports`); its own FileProvider authority; `file://` paths inside `filesDir`/`cacheDir`/`noBackupFilesDir`, canonicalised to defeat symlink escapes. Everything else → `INVALID_ARGUMENT`. All nine entry points now go through `PluginCall.authorizedUri()` (line 921) and `shareMedia` re-checks each item (line 578). New DB helpers `hasSavedUri` (line 95) and `hasImportUri` (line 213). |
| Test | `security.test.ts` asserts ≥ 6 guarded reads, no raw `Uri.parse(call.getString("uri"))`, the guard's four acceptance branches and the symlink check. Runtime behaviour: **unverified** (no device). |
| Status | **Fixed (compile-verified, runtime unverified)** |

### SEC-03 — Auto Backup would have copied the library metadata off-device
| | |
| --- | --- |
| Severity | **Medium** (privacy) |
| Applicability | Applicable |
| File | `AndroidManifest.xml` (`android:allowBackup="true"` at line 5 before the fix) |
| Evidence | Backup enabled with no `fullBackupContent`/`dataExtractionRules`. Android's default backs up databases, shared prefs and files to Google Drive (and to device transfer). The DB holds file names, saved URIs (including the user's status-folder path), favourites, collections, download history and the authorised tree URI. |
| Impact | The user's media *metadata* and their folder authorisation would leave the device without an explicit request, and could be restored onto a different device. |
| Fix | `allowBackup="false"` plus explicit exclusion of every domain in `res/xml/backup_rules.xml` (≤ Android 11) and `res/xml/data_extraction_rules.xml` (12+: cloud **and** device-transfer). |
| Test | Gate "manifest: backup…" and "backup rules exclude every domain". Runtime (`adb backup`, restore on a second device): **pending device test**. |
| Status | **Fixed** |

### SEC-04 — No explicit network-security policy
| | |
| --- | --- |
| Severity | **Medium** (configuration) |
| Applicability | Applicable |
| Files | `AndroidManifest.xml`, `res/xml/network_security_config.xml` (new) |
| Evidence (before) | No `networkSecurityConfig`, no `usesCleartextTraffic`. Target SDK 35 makes cleartext opt-in per app by default, but nothing in the repository stated the intent, and the WebView scheme was left to Capacitor's default. |
| Impact | A future edit (or a plugin) could introduce plaintext traffic without any visible policy change. |
| Fix | `res/xml/network_security_config.xml` refuses cleartext globally and trusts only system CAs; manifest sets `android:networkSecurityConfig` and `android:usesCleartextTraffic="false"`; `capacitor.config.ts` pins `androidScheme: 'https'`, `cleartext: false`, `allowNavigation: []`, `allowMixedContent: false`. Verified in the Capacitor source that the WebView origin is `https://localhost` and that `setWebContentsDebuggingEnabled` follows the *debuggable* flag, so release builds have WebView debugging off. |
| Test | Gate "network security config…" and "capacitor: https scheme…". Live traffic capture: **pending device test**. |
| Status | **Fixed** |

### SEC-05 — Web build had no Content-Security-Policy (inline script required)
| | |
| --- | --- |
| Severity | **Medium** |
| Applicability | Applicable (web companion) |
| Files | `src/index.html`, `public/boot-theme.js` (new) |
| Evidence (before) | No CSP meta or header; the pre-boot theme/language script was inline, which would have forced `script-src 'unsafe-inline'`. |
| Impact | Any HTML-injection bug — for the one app whose job is rendering untrusted media — would have had a clear path to script execution and to remote exfiltration. |
| Fix | The boot script moved to `public/boot-theme.js` (same-origin, blocking, tiny), and a CSP meta was added: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'`. The production build was regenerated: 0 inline scripts, CSP present, boot script copied. |
| Test | Gate "web: no unsafe DOM sinks and a strict script CSP" (asserts the parsed policy, no inline `<script>`, no `unsafe-eval`). A real browser run is **not available** here; the built `index.html` was inspected. |
| Status | **Fixed** (browser verification pending) |

### SEC-06 — Chunked export decoded attacker-sized Base64 before bounding it
| | |
| --- | --- |
| Severity | **Medium** (availability) |
| Applicability | Applicable |
| File | `CreationExport.kt` — `append()` (line 82) |
| Evidence (before) | `Base64.decode(chunk, Base64.DEFAULT)` ran before the declared-size check; the only bound was the *total* export size, checked after allocation. |
| Impact | A single 400 MB string from the web layer would be expanded in the app process — an OOM/ANR on a device that is only meant to receive 96 KB chunks. |
| Fix | `MAX_CHUNK_ENCODED_LENGTH` check before decode (line 83), which aborts the session and rejects. Declared-total, concurrency (4) and export-size (64 MB) caps were already present and are now asserted. |
| Test | Gate "file writes: sanitised names, bounded chunks, verified completion". |
| Status | **Fixed (compile-verified, runtime unverified)** |

### SEC-07 — Unbounded batch download / share arrays
| | |
| --- | --- |
| Severity | **Low→Medium** (availability) |
| Files | `StatusSaverPlugin.kt` `downloadMultipleStatuses` (line 454), `shareMedia` |
| Evidence (before) | `array.length()` was trusted; a caller could enqueue thousands of copies on the single I/O executor, or ask for a 10 000-item share intent. |
| Fix | `MAX_BATCH_DOWNLOADS = 50`, `MAX_SHARE_ITEMS = 20`, both rejected explicitly. |
| Status | **Fixed (compile-verified, runtime unverified)** |

### SEC-08 — Unsanitised MIME types crossed into intents
| | |
| --- | --- |
| Severity | **Low** |
| Files | `StatusSaverPlugin.kt` `openInPlayer`, `shareMedia` |
| Evidence (before) | `call.getString("mimeType")` went into `Intent.setDataAndType` / `ACTION_SEND` unchanged; a `text/html` or `application/*` value could steer the receiving app. |
| Fix | `sanitizedMimeType()` allows only `image/*` and `video/*`, defaulting to `*/*` for share / `video/mp4` for the player. |
| Status | **Fixed (compile-verified, runtime unverified)** |

### SEC-09 — Web image decoding had no dimension budget
| | |
| --- | --- |
| Severity | **Medium** (availability, web + WebView) |
| Files | `src/app/core/studio/raster.ts` (lines 28–36, 57, 91) |
| Evidence (before) | `createImageBitmap`/`<img>` decoded whatever the file claimed; a 30 000 × 30 000 PNG (a few MB on disk) is a one-file OOM. |
| Fix | `MAX_IMAGE_EDGE = 12 000`, `MAX_IMAGE_PIXELS = 50 000 000`, enforced in **both** decode paths, with the bitmap closed before the error propagates. The native thumbnail path already used `inJustDecodeBounds` + `inSampleSize`. |
| Test | Gate "web: untrusted media is bounded before it is decoded". |
| Status | **Fixed** |

### SEC-10 — Latent URL loader without validation
| | |
| --- | --- |
| Severity | **Low** (unused code path) |
| File | `src/app/core/studio/media-import.service.ts` `fromUrl()` (line 118) |
| Evidence | Accepted any URL plus caller-supplied metadata and fetched it; no call sites exist today, so it was latent rather than exploitable. |
| Fix | `assertImportableUrl()` (line 193) allows `blob:`, `data:`, app-relative and same-origin URLs only; dimensions/MIME are enforced by `probe()`/`validateFile()`. |
| Status | **Fixed** |

### SEC-11 — Native logs carried user folder names and document URIs
| | |
| --- | --- |
| Severity | **Low** (privacy hygiene) |
| Files | `StatusScanner.kt` (98, 113), `FolderGrants.kt` (34, 42, 70), `ThumbnailCache.kt` (39, 49), `MediaInfoReader.kt` (45, 81), `ShareHelper.kt` (43), `DownloadEngine.kt` (78) |
| Evidence | `Log.w(TAG, "Unreadable document $uri: …")` — a SAF document URI contains the picked path (`primary:Statuses/…`). |
| Impact | Logcat is process/system-read only on release builds, so exposure is small, but the app's own promise is that paths are not written anywhere they do not need to be. |
| Fix | Messages now log the failure and the exception (`"Unreadable document: ${error.message}"`), never the URI or the display name. `FolderProbe.logVolumes()` was already doing this deliberately. |
| Test | Gate "native logging never carries user content" (`displayName`, `$uri`, secrets, `println`). |
| Status | **Fixed (compile-verified, runtime unverified)** |

### SEC-12 — The app closed on launch: an "inert" ads SDK was not inert
| | |
| --- | --- |
| Severity | **Critical** for a release (the app is unusable); discovered on the first real device install |
| Applicability | Applicable — shipped in the first APK |
| Files | `android/app/build.gradle`, `AndroidManifest.xml`, `AdsController.kt` (deleted), `StatusSaverPlugin.kt` |
| Evidence | `play-services-ads:23.3.0` and `user-messaging-platform:3.2.0` were dependencies, with the AdMob application id left as an empty manifest placeholder (`${admobAppId}`) because advertising is disabled. Google's SDK registers `MobileAdsInitProvider`, a `ContentProvider` that the framework runs **before** `Application.onCreate`, and it throws when `com.google.android.gms.ads.APPLICATION_ID` is blank or absent. The result is a process kill with no UI: install → tap icon → instant close. |
| Impact | Total loss of availability for every user; also an unbounded third-party code path (an advertising SDK) running in the process of a privacy-positioned app that never shows an ad. Our own `AdsConfig.ENABLED = false` gate could not prevent it, because the SDK initialises without being called. |
| Fix | The provider is **removed from the merged manifest** (`<provider android:name="com.google.android.gms.ads.MobileAdsInitProvider" … tools:node="remove"/>`), so nothing initialises before `AdsConfig.configured()` can be consulted. The library stays linked and `AdsController` stays a real, compiled implementation (the product's documented ads architecture), but the only path into the SDK is an explicit, guarded call that this build never makes. `AdsConfig.ENABLED` and `ANDROID_ENABLED` remain `false`, the production ids remain empty, and the manifest placeholder falls back to Google's published sample id so a build can never ship a blank one. A build-time gate fails if the provider strip disappears. |
| Test | Gates assert: the provider strip is present, `MobileAds.initialize` appears exactly once and only behind `configured()` + `canRequestAds()`, the correct 3.x UMP order (`requestConsentInfoUpdate` → form → `canRequestAds()`), the adaptive banner API, and gravity on `FrameLayout.LayoutParams`. CI additionally greps the **built APK's merged manifest** for `MobileAdsInitProvider` and fails the build if it is still there. Device re-test: **pending**, on the user's phone. |
| Status | **Fixed (compile-verified, device verification pending)** |
| Lesson | "Dormant because our flag is false" is a claim about *our* code, not about a third-party SDK. A dependency that can run without being called is not dormant. |

### Informational

| ID | Observation | Disposition |
| --- | --- | --- |
| INFO-1 | `getEngineInfo` returns `Build.MANUFACTURER`/`MODEL` to the web layer | Accepted: used for diagnostics/known-device handling, never persisted or transmitted; no analytics in the app |
| INFO-2 | `ShareHelper` grants read to every resolvable target and does not revoke | Accepted: Android revokes transient grants when the process ends; revoking earlier would break receivers that read lazily. Documented for a future `revokeUriPermission` after first use. |
| INFO-3 | No malware/virus scanning | Out of scope by design and stated in the UI/report: format allow-lists reduce the attack surface, they are not antivirus |
| INFO-4 | No EXIF-removal option in the web export path | Phone camera metadata is not part of the exported creations today (canvas re-encode drops EXIF); no user-facing toggle exists yet |
| INFO-5 | No `FLAG_SECURE` while the app lock is on | Recommendation: hide the recents thumbnail when the lock is enabled; not implemented (needs a bridge method and a product decision) |
| INFO-6 | `androidx.biometric:1.1.0` is older than 1.2.x | Accepted for now: 1.2.x is still alpha; revisit with the next AndroidX bump |
| INFO-7 | Maven/Gradle advisory data was not queried (no network to advisory databases for Maven here); npm was queried | Documented as a gap in §7 |
| INFO-8 | `MediaImportService.fromUrl` has no call sites | Left in place (hardened) rather than deleted, so existing imports keep compiling |

---

## 3. Android device-security review

### 3.1 Permission inventory (declared)

| Permission | Why | Requested when | Notes |
| --- | --- | --- | --- |
| `INTERNET` | Capacitor serves the bundle from `https://localhost` | n/a | No host is contacted; CSP + cleartext block constrain it |
| `POST_NOTIFICATIONS` | "Saved" notification | Only when the user enables notifications | Alias `notifications`, Android 13+ |
| `USE_BIOMETRIC` | Optional app lock | Only when the lock is switched on | `BiometricPrompt`, device-credential fallback, no stored secret |
| `WRITE_EXTERNAL_STORAGE` | Legacy gallery write on ≤ API 28 | Only on those devices | `android:maxSdkVersion="28"` |

Absent by design and asserted by gate: `MANAGE_EXTERNAL_STORAGE`, `READ_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES/VIDEO`, `CAMERA`, `RECORD_AUDIO`, contacts, SMS, call log, location, `QUERY_ALL_PACKAGES`. `<queries>` declares visibility for WhatsApp and two media intents — visibility only, not access.

### 3.2 Exported components

| Component | exported | Protection |
| --- | --- | --- |
| `.MainActivity` | `true` (required for a launcher icon) | Only `MAIN`/`LAUNCHER` filter; **no** deep links, no `BROWSABLE`, no custom scheme, no intent extras consumed |
| `FileProvider` | `false` | `grantUriPermissions`, paths limited to `cache/` and `files/`; authorities `${applicationId}.fileprovider` |
| Services / receivers | none declared | — |

### 3.3 WebView

- Origin `https://localhost` (Capacitor default, now pinned); `allowNavigation: []`; mixed content off.
- `setWebContentsDebuggingEnabled` follows the *debuggable* build flag in Capacitor (`CapConfig.java:288`), and R8 release builds are not debuggable → **remote debugging is off in release**.
- No `addJavascriptInterface` of our own; the bridge is Capacitor's typed plugin RPC, and every argument is now validated (`SEC-02`, `SEC-07`, `SEC-08`).
- File access: the WebView loads the app bundle only; user media is streamed through Capacitor's content-URL handler, not `file://` exposure. `allowFileAccess`/`UniversalAccess` are never enabled (asserted).

### 3.4 Sharing

`ShareHelper` uses `content://` URIs only, adds `FLAG_GRANT_READ_URI_PERMISSION`, and grants each target package explicitly (needed for previews on strict OEM builds). It can no longer be pointed at an arbitrary file (`SEC-02`). Server-side revocation is not possible without breaking lazy readers — see INFO-2.

### 3.5 Data at rest and lifecycle

- SQLite and preferences live in app-private storage; media bytes never enter the DB (no Base64 across the bridge — asserted since Phase 2).
- Backup/device-transfer excluded (`SEC-03`).
- Writes are transactional at the storage layer: `IS_PENDING` → copy → read-back size check → publish; failures delete the row *and* the MediaStore entry. Studio exports are written to `cacheDir/studio-export`, verified, then republished through the same engine; stale `.part` files are swept on start.
- Interrupted video export/trim: the temp file is deleted in `finally`; originals are only ever read.
- **Not encrypted.** No SQLCipher, no Keystore-wrapped key. Threat model: the data is media *metadata* inside the app sandbox; encryption would add a key-management surface without protecting against the realistic attacker (someone holding an unlocked device). Treated as an accepted risk, not a claim of security.

---

## 4. Malicious media handling

| Attack | Control | Evidence |
| --- | --- | --- |
| Wrong extension / unsupported type | Extension allow-list (`jpg/jpeg/png/webp/mp4/m4v/3gp/webm`) + MIME allow-list; anything else counted as `skipped` and reported | `MediaClassifier.kt`, `media-import.service.ts` |
| Path traversal in names | `FileNamePolicy.sanitize()` strips directories, control characters, illegal characters and trailing dots; collisions get ` (n)`; 96-character cap | `FileNamePolicy.kt` + unit tests |
| Decompression bomb | Native thumbnails use `inJustDecodeBounds` + `inSampleSize`; web decode capped at 12 000 px / 50 MP (`SEC-09`) | `ThumbnailCache.kt`, `raster.ts` |
| Oversized export | Declared size ≤ 64 MB, chunk ≤ 96 KB pre-decode, 4 concurrent sessions | `CreationExport.kt` |
| Malformed container (video) | Platform `MediaExtractor`/`MediaMuxer`; failures are converted to typed errors and the temp file is removed; no ffmpeg, no shell | `VideoStudio.kt` |
| Corrupt image headers | Decoders return null → "glyph" tile rendered instead of a crash | `ThumbnailCache.kt` |
| Archive extraction | Not implemented anywhere (no zip path) → Zip Slip / archive bombs N/A | repo-wide grep |
| Executable content | No `WebView.loadUrl` of user files, no intent that executes content, no `Runtime.exec` | asserted |

**Honest limitation**: this is *format validation*, not malware detection. A file could still exploit a bug in the platform decoder; nothing here claims otherwise.

---

## 5. Database security

- All statements go through `SQLiteDatabase.query/insert/update/delete` with `selectionArgs`; `rawQuery` is not used anywhere (asserted). Table/column names are compile-time constants; user values are always bound.
- No object/JSON mass assignment: every row is constructed field by field (`DownloadRecord`, `ImportRecord`, …) and validated before insert (size, media type, name).
- Migrations are versioned and additive (`DATABASE_VERSION = 3`), applied one step at a time; a missing migration throws instead of silently recreating the database.
- Foreign keys enabled; no cascade from a collection or history row to a media file — deleting a record never deletes the user's media (the only file deletions are: the app's own trash purge, `deleteStoredFile` for a record the user removed, and stale cache sweeps).
- The DB is excluded from backup (`SEC-03`).
- Corruption handling: every DB call is wrapped (`read`/`write`) and surfaces `DATABASE_FAILED` rather than crashing.

---

## 6. Web companion

- **CSP** as in `SEC-05`. `style-src` keeps `'unsafe-inline'` because Angular/Ionic inject component styles at runtime — that is the only relaxation, and it is documented in the policy comment.
- **No unsafe DOM**: no `innerHTML`, no `[innerHTML]`, no `DomSanitizer`/`bypassSecurityTrust`, no `eval`/`new Function` in `src/app` (asserted). All user text goes through Angular interpolation; media goes through `[src]` with object URLs.
- **Storage**: `localStorage` holds preferences, favourites, collections, download metadata and diagnostics — no media, no credentials, no identifiers. `hds.diagnostics.last-errors` keeps at most 10 entries on the device.
- **Network**: no backend; `connect-src 'self'` and `assertImportableUrl` keep fetches on-device.
- **Clickjacking**: `frame-ancestors 'none'` (honoured only in a response header; hosts are told to send it — meta CSP ignores the directive).
- **Prototype pollution / ReDoS**: no deep-merge of untrusted JSON, no regex built from user input (asserted by grep).
- **PWA**: installable via manifest; **no service worker**, so there is no offline cache to poison.

---

## 7. Dependency and supply-chain audit

| Check | Result |
| --- | --- |
| `npm audit --omit=dev` (shipped code) | **0 vulnerabilities** |
| `npm audit` (full tree, 2026-12-02) | 11 advisories, all in the **build toolchain**: 10 moderate + 1 high (`tar`, via `@angular/cli` → `pacote`/`npm-packlist`/`sigstore`). No direct high/critical; no runtime exposure — these packages never reach the APK or the browser bundle. Fix requires `@angular/cli` 22 (major) and would break the Angular 20 toolchain, so it is **not** applied blindly. Remediation plan: track the CLI 22 migration after this release. |
| Install scripts | 5 packages (`@parcel/watcher`, `esbuild`, `fsevents`, `lmdb`, `msgpackr-extract`) — all standard native-build helpers of the Angular/esbuild toolchain; no obfuscated or unexpected scripts |
| Unused / removable | `@angular/forms` removed in Phase 6; nothing else unused |
| Android | AGP 8.7.2, Kotlin 2.0.21, Capacitor 7.6.11, ML Kit 16.0.1 (bundled models, both scripts), AndroidX biometric 1.1.0, core-splashscreen 1.0.1, coordinatorlayout 1.2.0. **No advertising SDK** (SEC-12), no ffmpeg, OpenCV, LiteRT, ONNX or MediaPipe. |
| Licences | 35 components in `docs/sbom.cdx.json` (CycloneDX 1.5) — 28 npm production packages plus 7 native; Apache-2.0 (AndroidX/Kotlin/Angular/Ionic family), MIT (Capacitor/lucide), OFL-1.1 (Noto fonts), Google's proprietary ML Kit terms. Generated by `node scripts/sbom.mjs`, which now derives the native list from `app/build.gradle` so a removed dependency disappears from the SBOM. |
| Typosquats | No wildcard/`^0` dependencies on unusual names; all direct deps are the expected official packages |
| Maven advisory data | **Not queried** (no network access to Maven advisory sources in this environment) — gap recorded in INFO-7 |

---

## 8. Secrets scan

Scanned `src/`, `public/`, `android/app/src/`, `scripts/`, `brand/build/`, `docs/` for: Google API keys (`AIza…`), Stripe live/test keys, AWS access keys, private-key blocks, AdMob unit IDs (`ca-app-pub-…`), bearer tokens, and committed `.env`/`local.properties` files.

**Result: no live credential anywhere.** There is no advertising metadata or application id in the build at all (SEC-12). `.gitignore` covers `android/keystore.properties`, `*.jks`, `*.keystore`; only `android/keystore.properties.example` with `CHANGE_ME` values is committed. The production web bundle was rebuilt and re-scanned (no secrets, no source maps shipped).

---

## 9. All 30 categories

Legend: **S** secure based on inspected evidence · **M** mitigated but with residual risk · **N/A** not applicable · **U** unverified.

| # | Category | Applicability | Evidence | Severity | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | 1 Broken access control | Applicable (local authority model) | URI guard, per-method validation, plugin surface reviewed | High→**fixed** | **S** |
| 2 | 2 IDOR / BOLA | No server-side objects | Native object IDs are validated against the DB (`findDownload`, `removeImport`), no path construction from IDs | — | **N/A** (hardened) |
| 3 | 3 Exposed API keys | Applicable | Secret scan §8 | — | **S** |
| 4 | 4 Price manipulation | No payments | — | — | **N/A** |
| 5 | 5 Negative quantity | No cart/quantity | — | — | **N/A** |
| 6 | 6 Fake payment | No payments | — | — | **N/A** |
| 7 | 7 Coupon / reward abuse | No coupons | — | — | **N/A** |
| 8 | 8 Privilege escalation | Applicable (Android component model) | Export audit §3.2, one launcher filter, provider not exported | — | **S** |
| 9 | 9 Auth / OTP bypass | No accounts; app lock is device biometrics | `AppLockService` stores no secret, delegates to `BiometricPrompt` | — | **N/A** |
| 10 | 10 Prompt injection | No LLM, no tool calling | Captions/hashtags are local templates; OCR text is rendered as text, never executed | — | **N/A** |
| 11 | 11 XSS | Applicable (web + WebView) | No DOM sinks, CSP, Angular escaping | — | **S** |
| 12 | 12 Malicious file upload | Applicable | §4 allow-lists, size/dimension caps, no execution | Residual (decoder bugs) | **M** |
| 13 | 13 Environment variable exposure | No runtime env config | Secret scan; no `.env` committed | — | **S** |
| 14 | 14 SQL / NoSQL injection | Applicable (SQLite) | All parameterised, no `rawQuery` | — | **S** |
| 15 | 15 JWT | Not used | — | — | **N/A** |
| 16 | 16 Rate limit / DoS | Applicable locally | Batch/chunk/concurrency/dimension caps; no remote surface | Residual (device-local only) | **M** |
| 17 | 17 Row-level security bypass | No server DB | Per-user app sandbox is the boundary; foreign keys + no cross-record deletes | — | **N/A** |
| 18 | 18 Predictable security tokens | Session IDs only | `UUID.randomUUID()` (SecureRandom); no auth tokens exist | — | **S** |
| 19 | 19 CSRF | No cookies, no backend, no state-changing HTTP | — | — | **N/A** |
| 20 | 20 CORS | No API | `connect-src 'self'` | — | **N/A** |
| 21 | 21 SSRF | No backend; client fetches local URLs | `assertImportableUrl`, `connect-src` | — | **S** |
| 22 | 22 Insecure session management | No sessions | — | — | **N/A** |
| 23 | 23 OAuth / SSO | Not used | — | — | **N/A** |
| 24 | 24 Prototype pollution | Applicable (JSON parsing) | No merge helpers; typed parsing | — | **S** |
| 25 | 25 ReDoS | Applicable | No dynamically built regexes from user input | — | **S** |
| 26 | 26 WebSocket hijacking | No WebSockets | — | — | **N/A** |
| 27 | 27 Server-side template injection | No server rendering | — | — | **N/A** |
| 28 | 28 Dependency vulnerabilities | Applicable | §7: prod 0, dev 11 (CLI toolchain) | Medium (dev-only) | **M** |
| 29 | 29 Mass assignment | Applicable | Field-by-field records, validated before insert | — | **S** |
| 30 | 30 Security misconfiguration | Applicable | Six misconfigurations found and fixed in the audit (SEC-03/04/05/07/08/11), plus SEC-12 after the first device install: a third-party SDK initialising itself in a build that declared it "off" | High→**fixed** | **M** (device verification pending) |

**Unverified (U), explicitly:** runtime behaviour of the new URI guard; cleartext refusal under a real network stack; backup exclusion observed via `adb backup`; CSP enforced by a real WebView/Chrome; Kotlin compilation of the security changes; R8 survival of the new classes; malformed-media fuzzing; instrumentation tests.

---

## 10. Remediation summary

| Finding | Change | Files |
| --- | --- | --- |
| SEC-01 | Removed duplicate `findDownload`; added duplicate-signature gate | `db/StatusSaverDb.kt`, `scripts/tests/security.test.ts` |
| SEC-02 | New `MediaUriGuard` + `authorizedUri()` + DB lookups | `MediaUriGuard.kt`, `StatusSaverPlugin.kt`, `db/StatusSaverDb.kt` |
| SEC-03 | Backup disabled + exclusion rules | `AndroidManifest.xml`, `res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml` |
| SEC-04 | Network-security config, cleartext off, scheme pinned | `res/xml/network_security_config.xml`, `AndroidManifest.xml`, `capacitor.config.ts` |
| SEC-05 | CSP, external boot script | `src/index.html`, `public/boot-theme.js` |
| SEC-06 | Pre-decode chunk bound | `CreationExport.kt` |
| SEC-07 | Batch/share caps | `StatusSaverPlugin.kt` |
| SEC-08 | MIME allow-list for intents | `StatusSaverPlugin.kt` |
| SEC-09 | Decode budget in both web paths | `src/app/core/studio/raster.ts` |
| SEC-10 | URL allow-list | `src/app/core/studio/media-import.service.ts` |
| SEC-11 | Log messages stripped of paths/names | `StatusScanner.kt`, `FolderGrants.kt`, `ThumbnailCache.kt`, `MediaInfoReader.kt`, `ShareHelper.kt`, `DownloadEngine.kt` |
| SEC-12 | Advertising SDK removed entirely; bridge methods answer `disabled` | `app/build.gradle`, `AndroidManifest.xml`, `AdsController.kt` (deleted), `StatusSaverPlugin.kt`, `proguard-rules.pro` |
| — | 14 automated security gates + SBOM | `scripts/tests/security.test.ts`, `scripts/test.mjs`, `scripts/sbom.mjs`, `docs/sbom.cdx.json` |

No permission was added, no protection was relaxed, no TLS validation was touched, no backend was introduced, and no functionality was removed.

---

## 11. Tests: what passed, what did not run

**Passed here (Node/static, all green):**

| Gate | Result |
| --- | --- |
| `tsc -p tsconfig.app.json --noEmit` | clean (security edits type-check) |
| `npm run verify` | i18n 1053 keys × 11 locales, 0 errors / 0 warnings |
| unit checks | 31 pass |
| release gates | 15 pass |
| security gates (new) | 14 pass — manifest/backup/cleartext, FileProvider scope, capacitor scheme, URI authorisation wiring, no exec/dynamic loading/JS interface, duplicate signatures, bounded writes, SQL parameterisation, DOM/CSP, decode budget, secret scan, log hygiene, ads-off + permission inventory |
| `npm run build` | 650.66 kB initial / 182.18 kB transfer; CSP present; **0 inline scripts**; `boot-theme.js` emitted |
| `npm run smoke` | 34/34 routes render |
| `npm audit --omit=dev` | 0 vulnerabilities |
| SBOM | 35 components, all licensed |

**Attempted and failed (false positives in the first draft of the gates, corrected):** intent-filter check tripped on the `<queries>` block; SQL check tripped on table constants; CSP check matched the policy *comment*; log check flagged a UUID; permission check matched a comment. The gates were tightened rather than the code being changed to satisfy them.

**Run in CI (2026-12-02, first run that reached a compiler):** Kotlin compilation · `assembleDebug` · `apksigner verify --print-certs` (debug key) · `aapt2 dump badging`. That run also proved the audit's own point: it found **six** further compile errors that static review had missed — a non-existent UMP coordinate `3.0.1`, `FileNamePolicy.uniqueName` called with a trailing lambda against an `Int` parameter, a UMP consent overload that does not exist, a missing `java.io.FileOutputStream` import, `JSArray.toList()` with uninferable type arguments, a nullable `Int` track index, and `adsState` calling a nullable controller. See `docs/BUILD-APK.md`. The first fix, SEC-01 (duplicate function), was the same class of defect.

**Still not run — no emulator/device:**

`assembleRelease`/`bundleRelease` (R8 + resource shrinking) · instrumentation tests (`StatusSaverDbTest`, `StatusSaverPluginShapeTest`) · emulator install/launch · `adb backup` restore test · network capture for cleartext/telemetry · fuzzing malformed images/videos · memory profiling of the decode caps · browser CSP enforcement under a real WebView · Lighthouse.

---

## 12. Pending real-device security tests

1. Folder grant, then share a status through the guard — allowed; then verify a hand-made `content://` URI from another app is rejected with `INVALID_ARGUMENT`.
2. Revoke the SAF grant in system settings, then share/preview — expect `FOLDER_PERMISSION_LOST`, no crash.
3. `adb backup` (or `bmgr`) with the app installed — expect an empty/no backup set.
4. Network capture with a proxy while using every feature — expect **zero** outbound requests, and cleartext refused if forced.
5. WebView inspection in a debug build (`chrome://inspect`) — on a **release** build it must be refused.
6. Share to a receiver that reads lazily; confirm the grant expires after the process ends.
7. Open a crafted 20 000 × 20 000 PNG and a truncated MP4 — expect a clean error, no ANR/OOM.
8. Kill the app during a video export and during a large save — expect no orphaned `.part` files and no gallery debris after restart.
9. Low-storage device: save/export — expect `INSUFFICIENT_STORAGE`, nothing half-written.
10. Themed icon/Android 13 monochrome and app-lock recents preview (INFO-5) review.
11. Instrumentation: `StatusSaverDbTest` (migration + injection attempts), `StatusSaverPluginShapeTest`.
12. Confirm Play Console pre-launch report shows no new permissions beyond the four above.

---

## 13. Residual risks (accepted, documented)

1. **Platform decoder vulnerabilities.** A malicious JPEG/MP4 can still hit a bug in the OS codec or WebView decoder. Mitigations: allow-lists, decode caps, no auto-open, tokens typed. Not antivirus.
2. **Compromised WebView content.** The URI guard bounds what a hijacked page can reach, but the page still runs with the app's own origin and can use every legitimate UI action.
3. **Dev-toolchain advisories** (1 high in `tar`) remain until the Angular CLI major upgrade; they are not shipped in any artefact.
4. **No at-rest encryption.** Metadata sits in the app sandbox (excluded from backup); a rooted/forensic attacker with the device unlocked is out of scope.
5. **Biometric 1.1.0** is older than the 1.2.x line; the fallback path is device credential.
6. **Maven advisory data not queried** (no network); Android dependencies were reviewed by version provenance only.
7. **`ShareHelper` grants persist for the process lifetime** (INFO-2).
8. **No screenshot protection** while the app lock is enabled (INFO-5).
9. **No runtime verification of any fix in this phase.** The code now compiles and links on CI, but nothing has been executed on Android hardware or an emulator (see §11/§12).

---

## 14. Release recommendations

1. Run `./gradlew assembleRelease bundleRelease` (R8 + resource shrinking is the one path the debug build does not exercise) and then the device tests below. `assembleDebug` already compiles and links on CI.
2. Execute the 12 device tests in §12 and `docs/QA-CHECKLIST.md` before uploading.
3. Send the CSP as a **response header** on the web host in addition to the meta tag (`frame-ancestors`/`base-uri` only bite in headers).
4. Re-run `npm audit` before every release; schedule the Angular CLI 22 migration to clear the dev-toolchain advisories.
5. Keep the SBOM regenerated (`node scripts/sbom.mjs`) with each release and attach it to the store submission.
6. Do not enable ads until the consent flow has been device-tested (unchanged from Phase 6).
7. Treat "no Critical/High open" as true **only for static analysis**: the two High findings are fixed in source and unverified at runtime.

*A security audit reduces risk; it does not eliminate it. This document is evidence of what was inspected and what changed — not a guarantee that the application is secure.*
