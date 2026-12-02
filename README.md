# HD Status Saver

**Save. Create. Share.**

A media companion for WhatsApp statuses, built as one Angular codebase that ships to Android
(Capacitor + a custom Kotlin plugin) and to the responsive web. Brand: **HD Status Saver** —
*Save. Create. Share.* — forest ivory identity, one logo across the app, launcher, splash and
PWA icons ([`docs/BRAND.md`](docs/BRAND.md)).

- **Phase 1 — interface foundation (done, merged).** Brand, design system, navigation shell,
  eleven languages, every screen interactive.
- **Phase 2 — native engine (done, merged).** Folder access through the Storage Access Framework,
  status scanning, image/video preview, download engine with MediaStore writes, SQLite history,
  favourites, native sharing.
- **Phase 3 — Creative Studio (done, merged).** Photo editor, video studio (Android), status,
  quote and meme creators, collage maker and image utilities — all offline, all free, all
  integrated with the Library. See [`docs/PHASE-3-REPORT.md`](docs/PHASE-3-REPORT.md).
- **Phase 4 — Smart Tools & on-device AI (merged).** Text from image (bundled ML Kit,
  English/Hindi/Marathi only), background cut-out, smart enhancement, caption and hashtag
  generators (built-in templates, not a language model), media information with duplicate and
  similarity checks, and a status assistant that hands over to the existing creators. Nothing
  uploads; nothing downloads; no paid API. See [`docs/PHASE-4-REPORT.md`](docs/PHASE-4-REPORT.md).
- **Phase 5 — product completion & monetization infrastructure (merged).** One typed
  preference record with a dedicated settings screen, storage manager, SQLite-backed
  collections, Recently Deleted, download history, notifications, optional biometric app
  lock, onboarding, help centre with 14 FAQ topics, privacy/terms screens, and an AdMob
  architecture that ships **fully disabled**: flags false, ids empty, and the SDK's
  automatic initialisation provider stripped from the manifest, because it crashed the app
  on launch before any flag could be read. See
  [`docs/PHASE-5-REPORT.md`](docs/PHASE-5-REPORT.md) and
  [`docs/SECURITY-AUDIT.md`](docs/SECURITY-AUDIT.md) SEC-12.
- **Phase 7 — security audit and hardening (this phase).** A 30-category security review of the
  whole stack with 11 findings fixed: native URI authorisation for every file the bridge
  touches (`MediaUriGuard`), backup/device-transfer exclusion, an explicit no-cleartext
  network policy, a strict CSP with the boot script externalised, bounded export chunks and
  batch sizes, MIME allow-lists for intents, web decode budgets, URL allow-lists, log hygiene,
  and a duplicate Kotlin declaration that would have broken the release build. Plus 14
  automated security gates and a generated SBOM. See
  [`docs/SECURITY-AUDIT.md`](docs/SECURITY-AUDIT.md).
- **Phase 6 — brand identity, hardening and release preparation (merged).** Final logo and
  full asset set (SVG sources + PNG exports), adaptive launcher icon with a monochrome layer,
  light/dark splash incl. the Android 12+ theme, web favicons and PWA metadata, branding wired
  through the shell, engineering audit with 15 fixed defects, R8 + signing configuration,
  crash handling, memory-keyed splash rewrite, and 15 automated release gates. Android
  artefacts and device testing remain pending a machine with the toolchain. See
  [`docs/PHASE-6-REPORT.md`](docs/PHASE-6-REPORT.md).

> **Demo mode.** The web build cannot read an Android status folder, so it runs a clearly
> labelled demo engine with sample media. Nothing in demo mode ever claims a file was written,
> shared or processed. On Android the real plugin is used; see
> [What is real vs. simulated](#what-is-real-vs-simulated).

---

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Angular 20 (standalone components, signals, `OnPush`) | Typed, tree-shakeable, lazy routes by default |
| Shell / overlays | Ionic 8 standalone (`IonModal`) in Material mode | One platform-identical sheet/dialog/gesture implementation |
| Native shell | Capacitor 7 + custom Kotlin plugin `StatusSaver` | Web build ships to Play Store; the plugin is the only native surface |
| Native APIs | Storage Access Framework, `MediaStore`, `ContentResolver`, `SQLiteOpenHelper`, Sharesheet + FileProvider | The documented, permission-safe way to read a folder the user chose and to publish media into the gallery |
| Styling | SCSS + CSS custom properties, single token layer | Light/dark, text scaling and per-script typography from one source |
| Icons | Lucide (one family, semantic names) | Consistent stroke weight; no mixed icon sets |
| Type | Noto Sans per script (latin, devanagari, bengali, telugu, tamil, gujarati, kannada, malayalam, gurmukhi, arabic) | Correct rendering for all 11 languages, on-device |

No UI kit, no icon pack beyond Lucide, no state library, no backend, no cloud SDK, no ads.

## Getting started

```bash
npm install
npm start             # dev server → http://localhost:4200 (demo engine)
npm run build         # production build → dist/hd-status-saver/browser
npm run verify        # i18n parity + hardcoded-string + native-layer checks + unit checks
npm run test          # unit checks only (esbuild + node, no browser)
```

Android (needs a JDK 21 and the Android SDK — see [Building for Android](#building-for-android)):

```bash
npm run build
npm run cap:sync      # copies the web build + regenerates the plugin list
cd android && ./gradlew assembleDebug
npm run cap:android   # optional: open in Android Studio
```

## Project structure

```
src/
  app/
    core/                 framework-agnostic product layer
      constants.ts        brand, version, phase, localStorage keys
      navigation.ts       the five primary destinations
      data/               demo media catalogue and tool catalogue (23 tools)
      models/             MediaItem, Collection, Tool — typed, no `any`
      native/             typed bridge: DTOs, plugin interface, error-code map
      engine/             MediaEngine seam: native adapter, demo adapter, mapper, errors
      smart/              Phase 4 engines: captions, hashtags, matting, enhancement,
                          perceptual hashing, EXIF facts, OCR bridge, text export
      services/           stores and device services (see below)
      utils/              search matching
    i18n/                 languages, per-locale dictionaries, runtime translator
    shared/icons.ts       Lucide registry keyed by semantic name
    shared/ui/            reusable component set (button, sheet, tile, …)
    layout/               app shell, top bar, bottom nav, rail, sidebar
    features/             one folder per destination, lazy loaded (incl. `smart/`)
  styles/                 tokens, base, layout primitives
  assets/images/          photographic media used by the demo engine only
android/                  Capacitor Android project + the StatusSaver Kotlin plugin
public/                   PWA manifest, app icons
scripts/verify.mjs        repository self-checks
scripts/test.mjs          unit checks (bundled with esbuild, run on Node)
docs/PHASE-2-REPORT.md    Phase 2 deliverable report: files, permissions, limitations, test plan
docs/PHASE-4-REPORT.md    Phase 4 deliverable report: model evaluation, tests, device test list
docs/PHASE-5-REPORT.md    Phase 5 deliverable report: 22-item status table, ad switchboard, device test list
docs/PHASE-6-REPORT.md    Phase 6 deliverable report: brand system, audit, QA, release status
docs/BRAND.md             Brand identity: concept, geometry, palette, variants, regeneration
docs/RELEASE.md           Build, sign, verify and publish Android + web artefacts
docs/QA-CHECKLIST.md      The 20-item real-device checklist (all items PENDING)
docs/SECURITY-AUDIT.md    Security audit: trust boundaries, findings, 30-category matrix, risks
docs/BUILD-APK.md         How to get an installable APK (CI workflow, local build, signing)
docs/sbom.cdx.json        Software bill of materials (CycloneDX) for shipped components
brand/                    Editable SVG sources, generators and PNG exports for the identity
```

### Native plugin (`android/app/src/main/java/app/hdstatussaver/plugins/statussaver/`)

| File | Responsibility |
| --- | --- |
| `StatusSaverPlugin.kt` | The Capacitor bridge: 27 `@PluginMethod`s, one I/O executor, progress events |
| `FolderGrants.kt` | Persist/release/verify SAF read grants, cover check for child URIs |
| `FolderProbe.kt` | Finds the status folders on each storage volume; never reads them |
| `TreeEnumerator.kt` | Breadth-first `DocumentsContract` traversal, cycle-safe, depth-capped |
| `StatusScanner.kt` | Extension policy, size/mtime, duplicate ids, skips unreadable entries |
| `MediaClassifier.kt` | Extension ⇄ MIME ⇄ media type, canonical duplicates |
| `StatusMedia.kt` | DTO that matches the TypeScript `StatusMediaDto` 1:1 |
| `ThumbnailCache.kt` | Small JPEG thumbnails in the app cache, LRU eviction, no full-res bitmaps kept |
| `DownloadEngine.kt` | Read → verify → `MediaStore` insert (`Pictures|Movies/HD Status Saver/`) → verify → metadata |
| `FileNamePolicy.kt` | Sanitising and `name (1).ext` conflict resolution |
| `ShareHelper.kt` | Sharesheet with content URIs and temporary read grants |
| `MediaInfoReader.kt`, `StorageStats.kt`, `AppProbe.kt` | Media metadata, free space, WhatsApp/Business installed checks |
| `StatusSaverErrors.kt` | Structured error codes (the same codes the web layer maps to copy) |
| `db/StatusSaverDb.kt`, `db/Records.kt` | SQLite schema, migrations and typed rows |

### State & services (web)

| Service | Responsibility |
| --- | --- |
| `MediaEngine` (`MEDIA_ENGINE`) | The seam between UI and device. Native adapter on Android, demo adapter in the browser |
| `FolderAccessService` | Selected folder, persisted grant state, probe list, request/verify/revoke |
| `StatusStore` | Scan lifecycle and states, tabs, search, selection, manual import, WhatsApp launch |
| `MediaStore` | Library, saved/favourite/deleted state, collections, real download records |
| `DownloadsRepository` | Reads the SQLite-backed download list, detects files removed outside the app |
| `SaveService` | Save pipeline: per-item progress, success, duplicates, failures with error codes |
| `LibraryViewStore` | Library browsing state (tab, sort, filters, view, selection) survives navigation |
| `TranslationService` | Runtime dictionary, `t()` with `{placeholders}` + English plurals, Intl formatting |
| `ThemeService` | Light/dark/system + text scale, persisted, applied to `<html>` |
| `ViewportService` | mobile / tablet / desktop signal driving the navigation structure |
| `ToastService`, `StorageService`, `PreferencesService`, `PreviewService` | Feedback, guarded storage, download prefs, preview routing context |

## Screens

| Route | Screen | Phase 2 behaviour |
| --- | --- | --- |
| `/home` | Home | Status hero with real counts and scan, recently saved from the library, collections |
| `/statuses` | Statuses | Real scan of the chosen folder, All/Images/Videos + counts, search, refresh, multi-select, bulk download, every state (scanning, refreshing, empty, no permission, folder unavailable, scan error) |
| `/preview/:id` | Media preview | Full-screen image (pinch/zoom where the platform allows, prev/next, swipe) and real `<video>` playback; save, share, favourite, details |
| `/create` | Create Studio | Tool grid with real destinations — all 23 tools implemented, recent creations |
| `/studio/photo` | Photo editor | Crop, rotate, flip, 7 adjustments, 8 filters, compare, undo/redo, JPEG/PNG/WEBP export |
| `/studio/status` | Status creator | 9:16 canvas (plus 4:5, 1:1, 16:9), backgrounds, text/image/shape/sticker layers, 8 templates |
| `/studio/quote` | Quote card | Text + author attribution on editable backgrounds |
| `/studio/meme` | Meme | Top/bottom text layouts |
| `/studio/collage` | Collage maker | 2–9 images, 13 layouts, spacing/radius/background, per-frame reposition |
| `/studio/resize` · `/studio/compress` · `/studio/convert` | Image utilities | Presets, ratio lock, quality, format conversion with output size |
| `/studio/video` | Video studio | Android: trim, mute, compress, frame capture. Web: info + frame capture, the rest explained as Android-only |
| `/studio/merge` · `/studio/gif` · `/studio/convert` | Merge / GIF / converter | Merge: 2–10 clips with reorder + cancellation (Android). GIF: real animated GIF89a on Android and in the browser. Convert: MP4 (H.264) transcode (Android) |
| `/smart` | Smart tools | Four groups (text, photo fixes, file details, assistant) with rule-based vs on-device-model labels |
| `/smart/ocr` | Text from image | Extract, edit, copy, share or save recognised text; unsupported scripts listed instead of guessed |
| `/smart/captions` · `/smart/description` | Caption writer | 12 categories × 6 tones × 3 lengths from built-in templates |
| `/smart/hashtags` | Hashtags | Bundled tag sets, no trending claims |
| `/smart/enhance` | Enhance photo | Auto settings from the histogram, six manual sliders, hold-to-compare, PNG/JPEG export |
| `/smart/background` | Remove background | Colour cut-out, transparent PNG or new background, honest edge warnings |
| `/smart/info` | Media information | Dimensions, ratio, size, colour, EXIF, SHA-256, duplicates and similar files; read-only |
| `/smart/assistant` | Status assistant | Suggests a line, then opens the existing status creator or photo editor |
| `/library` | Library | All/Images/Videos/Favourites/Recent from real download records, search, sort, multi-select, remove-from-history vs delete-file, share, favourite |
| `/tools` | Tools | Searchable directory of all 23 tools, every one opening its real screen |
| `/smart/search` | Smart Search | Deterministic search over Library + scanned statuses (name/date/size/tags/collection/stored OCR text), filters, sorts, search history |
| `/smart/vault` | Private Vault | AES-256-GCM encrypted media, Android-Keystore key, PIN (PBKDF2 verifier) + biometric unlock, auto-lock; Android-only, explained in the browser |
| `/smart/import` | Import | Share-sheet (`ACTION_SEND`/`SEND_MULTIPLE`) and file-picker intake through the verified save pipeline; links are validated, never fetched |
| `/tools/:id` | Tool detail | Redirects to the tool's real screen; only unknown ids show a fallback |
| `/settings` | Settings | Theme, text size, language, download prefs, **status folder card** (choose/change/remove access), storage breakdown |
| `/settings/language` | Language | 11 languages in their own script, instant switch, persisted, RTL for Urdu |

## Internationalisation

- **11 locales** — English, Hindi, Marathi, Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam,
  Punjabi, Urdu. One flat, typed key namespace (**1150 keys**) per language, including all Phase 2,
  Phase 3 and Phase 4 copy: folder instructions, permission explanations, scanning, empty states, download progress,
  storage errors, preview controls, confirmations, manual import.
- **No hardcoded UI copy.** `npm run verify` fails on literal text, literal
  `placeholder`/`aria-label`/`title`/`alt` values, or unknown keys.
- **Parity enforced** — every locale implements exactly the English key set with identical
  `{placeholders}`; duplicate and empty values fail verification.
- **Urdu RTL**: the document flips direction; directional icons mirror via `.u-mirror`; logical
  CSS properties are used throughout.
- **Loading strategy**: English ships in the initial bundle; every other dictionary is a lazy
  chunk loaded *before* the switch. The initial language is resolved and loaded before Angular
  boots (no English flash for a returning Hindi user).

## Design system

Unchanged from Phase 1 — forest `#183B35` primary, `#416B55` secondary, `#A9C7AD` accent, paper
`#F5F5F0`, ink `#202823`, night `#0E1512`; semantic tokens for both themes; one Lucide icon
family keyed by semantic name; the media viewer is intentionally always dark.

## Storage access model

Android gives no app permission to read another app's folder. HD Status Saver therefore asks the
user to choose the WhatsApp status folder once with `ACTION_OPEN_DOCUMENT_TREE`:

1. Probe the known locations (`Android/media/com.whatsapp/WhatsApp/Media/.Statuses`, the Business
   equivalent, and the pre-Android-11 layout) to tell the user exactly where to navigate.
2. The user picks the folder in the system picker; the read grant is persisted with
   `takePersistableUriPermission`.
3. Access is re-verified on every scan and after a restart; if the grant is gone the UI says so
   and offers to choose the folder again.
4. Some vendor pickers hide folders starting with a dot. In that case the app says so plainly and
   offers **Select files manually** (`ACTION_OPEN_DOCUMENT`), which reads only the files the user
   tapped.

Saves go through `MediaStore` into `Pictures/HD Status Saver/` (images) and
`Movies/HD Status Saver/` (videos) on Android 10+, with a direct-file fallback capped at
`WRITE_EXTERNAL_STORAGE` (API ≤ 28). Original bytes and extensions are preserved.

## What is real vs. simulated

| Capability | Phase 2 |
| --- | --- |
| Navigation, theme, text size, language switching, persistence | **Real** |
| Folder selection, persisted access, revocation, manual import | **Real on Android** — implemented against SAF; not yet run on a device (see report) |
| Status scanning, filtering, search, counts | **Real on Android**, demo engine in the browser (labelled "Demo build") |
| Image and video preview | **Real** — `content://` previews, native `<video>` element, no base64 |
| Single and bulk download to the gallery | **Real on Android** — MediaStore insert, verified before success is reported |
| Library history, favourites, remove vs delete | **Real on Android** (SQLite); persisted demo library in the browser |
| Native sharing | **Real on Android** — Sharesheet with content URIs and temporary grants |
| Photo editing, status/quote/meme creation, collages, resize/compress/convert | **Real** — canvas-based, offline, saved as new files (Android via MediaStore, web via IndexedDB); device-run still pending |
| Video trim/mute/compress | **Real on Android** — `MediaExtractor`/`MediaMuxer`/`MediaCodec`; the browser reports the capability as unavailable and disables the buttons |
| Text from image (OCR) | **Real on Android only** — bundled ML Kit Latin + Devanagari, offline; the browser shows a real unsupported state and produces no text |
| Background removal, enhancement, media facts, duplicates, captions, hashtags | **Real everywhere** — canvas and plain TypeScript; captions and hashtags are built-in templates, labelled as such, never called AI |
| Local model download / model manager | **Not implemented** — nothing is ever downloaded; the OCR models ship inside the APK |
| AI tools, vault, ads, accounts, cloud | **Not implemented** — the app is free and offline only; Phase 4's text tools are local templates, and the only model is ML Kit's offline OCR |

The browser build keeps the demo engine so the UI can be reviewed without a device. It always
shows the demo label in statuses, preview and settings, and reports simulated saves as simulated.

## Verification

```bash
npm run verify     # dictionaries, templates, native-layer guards
npm run test       # Node unit checks (bridge parity, DTO mapping, errors)
npm run build      # AOT build, strict templates
npm run smoke      # boots the built app in happy-dom and asserts all 15 routes render
```

`npm run smoke` exists because a green build is not proof: it caught a missing
`STUDIO_ENGINE` provider that `tsc` and `ng build` both accepted. It still is not a device —
canvas, IndexedDB and codecs are stubbed there.

`scripts/verify.mjs` checks dictionary parity and placeholders, rejects hardcoded copy and literal
accessibility attributes, validates every translation key used in templates and code, fails on
stray `console.log`/scaffold files, and additionally guards the native layer:

- the Kotlin bridge and the TypeScript plugin contract declare **exactly the same methods**;
- every `error.*` key referenced from code exists in all eleven dictionaries;
- `AndroidManifest.xml` never requests `MANAGE_EXTERNAL_STORAGE`, `READ_EXTERNAL_STORAGE` or
  `READ_MEDIA_*`, and `WRITE_EXTERNAL_STORAGE` stays capped at API 28;
- no plugin source base64-encodes media and no Kotlin file logs URIs or paths.

`scripts/test.mjs` bundles `scripts/tests/engine.test.ts` with esbuild and runs it on Node:
error-code coverage, DTO mapping, demo engine behaviour, search matching, KOTLIN⇄TS bridge parity
and cross-language error-code parity.

**Not run in this environment:** Gradle, Android unit/instrumented tests, `cap run`. The sandbox
has no JDK, Android SDK, `adb` or Kotlin compiler, so all Kotlin is compiler-unverified.

## Building for Android

No binary is committed; an APK needs a JDK 21 and Android SDK 35. The easiest route is CI:
**Actions → "Android APK" → Run workflow**, then take the `.apk` from the run's Artifacts
(pushing a `v*` tag also attaches it to that Release as a direct download).

```bash
# local: prerequisites JDK 21, Android SDK (platform 35, build-tools 35), device or emulator
npm run build && npm run cap:sync
cd android && ./gradlew assembleDebug          # or: ./gradlew testDebugUnitTest
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The debug build has a `.debug` suffix on the applicationId, so it installs alongside a
release build and can never touch a real library. Sideloading, signing and CI details:
[`docs/BUILD-APK.md`](docs/BUILD-APK.md).

## Known limitations (Phase 4)

- **No Android build or device run was possible here**; all Kotlin, including the new
  `OcrEngine.kt` and the ML Kit dependency resolution, is compiler-unverified. OCR is
  *implemented but untested on a device* — see the status buckets in
  `docs/PHASE-4-REPORT.md` and its pending-device-test list.
- **OCR reads only Latin and Devanagari** (English, Hindi, Marathi). The eight other scripts are
  listed as unsupported in the UI; no text is guessed for them.
- **Background removal is colour math, not segmentation.** Busy backgrounds leave edges; the page
  warns before export and never substitutes a blur. Export is capped at 3000 px on the long edge.
- **Enhancement cannot restore detail** and does not change resolution; the copy says so.
- **Captions and hashtags are built-in templates.** No language model, no trending data. Only
  English, Hindi and Marathi have their own banks — the other locales show a notice and fall back.
- **Video frame rate and audio-track presence are not available**; the media-info page shows
  "Not available" instead of estimating them.
- **No model manager**: nothing is ever downloaded, so there is nothing to download, verify or remove.
- **Video trimming/compression on the web is disabled on purpose.** A re-encoder the browser can
  be trusted with (ffmpeg.wasm) would add ~25 MB and break offline-first, so the buttons explain
  instead of pretending.
- **Merging clips is implemented** (v1.1.0): up to 10 clips, normalised then
  sample-concatenated natively with reorder, progress and cancellation. If the clips'
  audio formats disagree, the output is silent and the UI says so.
- Filters and blur/sharpness need `ctx.filter`; on a WebView without it those stages are identity
  rather than a wrong-looking render.
- No size estimate is shown for video compression: a reliable number does not exist before the
  encode runs, so the UI does not guess.
- Screenshots of the finished tools are missing for the same reason as the device tests: this
  sandbox has no browser or device to capture them.

## Known limitations (Phase 2)

- **No Android build or device run was possible here** (no JDK/SDK/adb in the build sandbox).
  Kotlin compiles have not been attempted; expect small fixes on the first real build. See
  `docs/PHASE-2-REPORT.md` for the device test plan and the exact list of what is unverified.
- Some OEM pickers hide dot-folders (`.Statuses`); those devices get the manual-import path and a
  localised explanation rather than a broken scan.
- Statuses only exist while WhatsApp keeps them on disk (24 h). Viewing the status in WhatsApp
  again is the only way to make it reappear.
- No background/periodic scanning; scans run on demand and are de-duplicated by document URI.
- Thumbnails are cached JPEGs in the app cache (bounded LRU); the library shows the saved file's
  own thumbnail from MediaStore.
- The final logo is still a text wordmark (`HD`).
- Dark/light, RTL and responsive behaviour are implemented from tokens; no automated visual
  regression suite runs in this environment.
