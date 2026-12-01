# HD Status Saver

**Save. Create. Share.**

A media companion for WhatsApp statuses, built as one Angular codebase that ships to Android
(Capacitor + a custom Kotlin plugin) and to the responsive web.

- **Phase 1 — interface foundation (done, merged).** Brand, design system, navigation shell,
  eleven languages, every screen interactive.
- **Phase 2 — native engine (this branch).** Folder access through the Storage Access Framework,
  status scanning, image/video preview, download engine with MediaStore writes, SQLite history,
  favourites, native sharing.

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
      services/           stores and device services (see below)
      utils/              search matching
    i18n/                 languages, per-locale dictionaries, runtime translator
    shared/icons.ts       Lucide registry keyed by semantic name
    shared/ui/            reusable component set (button, sheet, tile, …)
    layout/               app shell, top bar, bottom nav, rail, sidebar
    features/             one folder per destination, lazy loaded
  styles/                 tokens, base, layout primitives
  assets/images/          photographic media used by the demo engine only
android/                  Capacitor Android project + the StatusSaver Kotlin plugin
public/                   PWA manifest, app icons
scripts/verify.mjs        repository self-checks
scripts/test.mjs          unit checks (bundled with esbuild, run on Node)
docs/PHASE-2-REPORT.md    Phase 2 deliverable report: files, permissions, limitations, test plan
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
| `/create` | Create Studio | Unchanged from Phase 1 — tools arrive later |
| `/library` | Library | All/Images/Videos/Favourites/Recent from real download records, search, sort, multi-select, remove-from-history vs delete-file, share, favourite |
| `/tools` | Tools | Searchable directory (23 tools, all "soon") |
| `/tools/:id` | Tool detail | Honest "arrives next release" state |
| `/settings` | Settings | Theme, text size, language, download prefs, **status folder card** (choose/change/remove access), storage breakdown |
| `/settings/language` | Language | 11 languages in their own script, instant switch, persisted, RTL for Urdu |

## Internationalisation

- **11 locales** — English, Hindi, Marathi, Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam,
  Punjabi, Urdu. One flat, typed key namespace (**473 keys**) per language, including all Phase 2
  copy: folder instructions, permission explanations, scanning, empty states, download progress,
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
| Editing, AI tools, vault, ads | **Not implemented** — each screen states this plainly |

The browser build keeps the demo engine so the UI can be reviewed without a device. It always
shows the demo label in statuses, preview and settings, and reports simulated saves as simulated.

## Verification

```bash
npm run verify     # dictionaries, templates, native-layer guards + unit checks
npm run build      # AOT build, strict templates
```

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

```bash
# prerequisites: JDK 21, Android SDK (platform 35, build-tools 35), an emulator or device
npm run build && npm run cap:sync
cd android && ./gradlew assembleDebug          # or: ./gradlew testDebugUnitTest
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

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
