# Phase 2 — Native engine, storage access and download system

**Branch:** `arena/7bd8eb0f-hd-status-saver` · **Base:** `5a3d8bc` (Phase 1, merged) ·
**Status:** implementation complete, **not device-verified** — the build sandbox has no JDK,
Android SDK, `adb` or Kotlin compiler. Everything below marks precisely what was executed and
what still needs a device.

---

## 1. What was built

| Area | Delivered |
| --- | --- |
| Storage access | SAF `ACTION_OPEN_DOCUMENT_TREE`, persisted read grant, re-verification after restart, revocation, manual `ACTION_OPEN_DOCUMENT` import, folder probe for WhatsApp/Business on every volume |
| Native plugin | `StatusSaver` Kotlin plugin — 27 methods, one I/O executor, progress events, structured error codes, no path leakage |
| Detection | Extension/MIME policy, stable ids, duplicate suppression, unreadable/missing entry tolerance, no hardcoded sample media in production |
| Preview | Full-screen image viewer (prev/next, swipe, zoom where supported, save/share/favourite/details) and real `<video>` playback with native controls, error fallback, no base64 |
| Download engine | Read → verify → `MediaStore` write → verify → SQLite metadata → UI update; single, bulk, duplicate detection, progress, retry, conflict-safe names |
| Persistence | SQLite v1: `downloads`, `favorites`, `storage_settings`, `imports` with indexes and an append-only migration list |
| Library | Real saved media, All/Images/Videos/Favourites/Recent, search/filter/sort, remove-from-history vs delete-file, stale-record detection |
| Sharing | Android Sharesheet with content URIs and temporary read grants, single and multiple files |
| i18n | 473 keys × 11 locales including every Phase 2 string; Urdu RTL preserved |
| Guards | `npm run verify` now also checks bridge parity, error-copy coverage, manifest permissions and base64/path-logging |

Phase 1 UI, tokens, navigation, `hds-` prefix and the multilingual architecture were preserved;
no screen was redesigned.

## 2. Files

### Created — Android (`android/`, new project via `cap add android`, then modified)

```
android/app/src/main/java/app/hdstatussaver/MainActivity.java          registers the plugin
android/app/src/main/java/app/hdstatussaver/plugins/statussaver/
  StatusSaverPlugin.kt   FolderGrants.kt    FolderProbe.kt     TreeEnumerator.kt
  StatusScanner.kt       MediaClassifier.kt StatusMedia.kt     ThumbnailCache.kt
  DownloadEngine.kt      FileNamePolicy.kt  ShareHelper.kt     MediaInfoReader.kt
  StorageStats.kt        AppProbe.kt        StatusSaverErrors.kt
  db/StatusSaverDb.kt    db/Records.kt
android/app/src/test/java/…/FileNamePolicyTest.kt        JVM unit test
android/app/src/test/java/…/MediaClassifierTest.kt       JVM unit test
android/app/src/androidTest/java/…/StatusSaverDbTest.kt  instrumented DB round-trip
android/app/src/androidTest/java/…/StatusSaverPluginShapeTest.kt  bridge shape assertions
android/app/src/main/res/xml/file_paths.xml              FileProvider paths (cache/files only)
```

### Created — web

```
src/app/core/native/status-saver.types.ts     error-code union + every DTO
src/app/core/native/status-saver.plugin.ts    typed registerPlugin<StatusSaverPlugin>('StatusSaver')
src/app/core/native/error-keys.ts             native code → dictionary key
src/app/core/engine/media-engine.ts           MediaEngine interface + DI token + provider factory
src/app/core/engine/native-media.engine.ts    adapter over the plugin (Capacitor.convertFileSrc)
src/app/core/engine/demo-media.engine.ts      browser simulation, writesFiles = false
src/app/core/engine/media-mapper.ts           DTO → MediaItem
src/app/core/engine/engine-error.ts           EngineError, normalisation, cancellation helpers
src/app/core/services/folder-access.service.ts
src/app/core/services/downloads.repository.ts
scripts/test.mjs                              unit-check runner (esbuild + Node)
scripts/tests/engine.test.ts, scripts/tests/helpers.ts
docs/PHASE-2-REPORT.md                        this report
```

### Modified

```
android/build.gradle, android/app/build.gradle   Kotlin 2.0.21 plugin, Java/Kotlin 21, test options
android/app/src/main/AndroidManifest.xml         minimal permissions + package visibility + FileProvider
AndroidManifest, res/xml/file_paths.xml          share + thumbnail paths
src/app/app.config.ts                            MEDIA_ENGINE_PROVIDER
src/app/core/constants.ts                        APP_PHASE = 'Phase 2'
src/app/core/models/media.model.ts               MediaItem gains native fields; SourceApplication/FolderType
src/app/core/services/status-store.ts, media-store.ts, save.service.ts
src/app/core/utils/media-search.ts               case-insensitive name/tag search
src/app/features/{home,statuses,library,settings,preview}/*   wired to real stores
src/app/shared/ui/media-tile/*                   placeholder + selection + progress states
src/app/i18n/translations/*.ts                   11 locales → 473 keys
scripts/verify.mjs                               Phase 2 native-layer guards
package.json                                     version 2.0.0-phase2, `test` script, verify chains tests
angular.json                                     component-style warning budget 8 kB → 9 kB
README.md                                        Phase 2 documentation
```

The budget change is deliberate: the full-screen viewer is one component stylesheet and reached
8.4 kB once real video controls were added; the error ceiling stays at 16 kB.

## 3. Native plugin API

`@CapacitorPlugin(name = "StatusSaver")`, permission alias `storageLegacy` (legacy
`WRITE_EXTERNAL_STORAGE` ≤ API 28), all I/O on a single-thread executor `hds-status-io`, event
`downloadProgress { id, percent }`.

| Group | Methods |
| --- | --- |
| Storage access (5) | `requestStatusFolderAccess`, `getSelectedFolder`, `verifyFolderAccess`, `revokeFolderAccess`, `selectMediaFiles` |
| Scanning (4) | `scanStatuses`, `refreshStatuses`, `getMediaFileInformation`, `getMediaThumbnail` |
| Downloads (4) | `downloadStatus`, `downloadMultipleStatuses`, `getDownloadProgress`, `deleteDownload` |
| Sharing (3) | `shareMedia`, `shareMultipleMedia`, `openInPlayer` |
| Storage info (2) | `getAvailableStorage`, `probeStatusFolders` |
| Library/history (6) | `listDownloads`, `verifyDownloads`, `toggleFavorite`, `listFavorites`, `listImports`, `removeImport` |
| Support (3) | `getEngineInfo`, `openWhatsApp`, `clearThumbnailCache` |

**Contract:** `src/app/core/native/status-saver.plugin.ts` mirrors these signatures 1:1; the
`verify` script fails if either side drifts. Every response is a plain DTO — content URIs and
`file://` **preview** URLs only, never the app's internal data directory, never base64 media.

**Error codes** (`StatusSaverErrors.kt` → `error-keys.ts` → dictionaries):
`NO_FOLDER_SELECTED`, `FOLDER_PERMISSION_LOST`, `FOLDER_UNREADABLE`, `READ_FAILED`, `FOLDER_EMPTY`,
`PICKER_CANCELLED`, `CANCELLED`, `PICKER_UNAVAILABLE`, `SCAN_FAILED`, `SOURCE_MISSING`,
`UNSUPPORTED_FORMAT`, `WRITE_FAILED`, `INSUFFICIENT_STORAGE`, `NO_SHARE_TARGET`,
`PLAYER_UNAVAILABLE`, `WHATSAPP_NOT_INSTALLED`, `STORAGE_UNAVAILABLE`, `DATABASE_FAILED`,
`INVALID_ARGUMENT`.

## 4. Storage access, honestly

- Access is only ever via the system picker. There is **no** `MANAGE_EXTERNAL_STORAGE`, no
  `READ_EXTERNAL_STORAGE`, no `READ_MEDIA_*`, no WhatsApp private-data access, no
  `/sdcard` scanning.
- Status folders are probed (never read) on the primary and removable volumes:
  `Android/media/com.whatsapp/WhatsApp/Media/.Statuses`,
  `Android/media/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses` and the pre-Android-11
  `WhatsApp/Media/.Statuses` equivalents. The probe result drives the on-screen navigation
  instructions.
- The grant is persisted (`takePersistableUriPermission`, read only) and re-verified on launch and
  before every scan; child URIs are validated against the persisted tree with a prefix check.
- **Known platform restriction:** several OEM pickers (and some DocumentsUI versions) hide
  directories whose name starts with a dot, so `.Statuses` may be unpickable. The app says this
  explicitly in 11 languages and offers **Select files manually**
  (`ACTION_OPEN_DOCUMENT`, multiple selection). Files picked that way are listed with the
  "Using files you selected" state — they are never presented as an auto-scan result.
- If WhatsApp has not cached a status, the folder is empty and the empty state explains that the
  status must be viewed in WhatsApp first.

## 5. Detection engine

- Accepted: images `jpg/jpeg/png/webp`; videos `mp4/m4v/3gp/webm`. Anything else is skipped, not
  guessed.
- `id` = SHA-1 of the document URI (stable across scans and restarts), MIME from
  `DocumentsContract`, name/size/mtime from the cursor; unreadable entries are counted and
  reported rather than aborting the scan.
- Scans are on demand and single-flight: a refresh request while a scan is already running is
  ignored instead of starting a second traversal. Traversal is depth-capped and cycle-safe and
  only ever walks the granted tree.
- Demo media exists only in the browser adapter; the production Android path has no sample data.

## 6. Download engine

```
openInputStream(source) → copy to app cache (128 KB buffer)
  → verify bytes > 0 and mime/extension policy
  → free-space check (5 MB headroom)
  → MediaStore insert RELATIVE_PATH Pictures|Movies/HD Status Saver/ with IS_PENDING=1
  → copy, verify written size, mime preserved
  → IS_PENDING=0
  → SQLite downloads row (unique saved_uri) → UI update / progress event
```

- Names are sanitised; conflicts become `name (1).ext`, checked against both MediaStore and the DB.
- Success is only reported after the destination is verified; failures map to
  `SOURCE_MISSING`, `INSUFFICIENT_STORAGE`, `WRITE_FAILED`, `UNSUPPORTED_FORMAT`.
- Bulk downloads stream one at a time with per-item progress; one failure never aborts the rest.
- Android 9 and below fall back to a direct file write under
  `Pictures/HD Status Saver/` (the only place `WRITE_EXTERNAL_STORAGE`, capped at API 28, is used).

## 7. SQLite

`hd_status_saver.db`, version 1, append-only `MIGRATIONS` list.

| Table | Columns | Indexes |
| --- | --- | --- |
| `downloads` | `id`, `original_file_name`, `saved_file_name`, `saved_uri` (unique), `mime_type`, `media_type`, `file_size`, `downloaded_at`, `source_application`, `content_hash` | `downloaded_at DESC`, `media_type` |
| `favorites` | `id`, `media_id` (unique), `created_at` | `media_id` |
| `storage_settings` | `id CHECK(id=1)`, `selected_folder_uri`, `folder_type`, `created_at`, `updated_at` | primary key |
| `imports` | manually picked documents (uri, name, size, mime, added_at) | `added_at DESC` |

Only metadata is stored — never file bytes. `verifyDownloads` cross-checks each row against
MediaStore so records whose files were deleted elsewhere can be removed; dead URIs never crash a
screen.

## 8. Permissions introduced

| Permission / declaration | Why | Bounds |
| --- | --- | --- |
| `INTERNET` | Capacitor serves the app from a local WebView origin | No backend, no telemetry; the app makes no network calls |
| `WRITE_EXTERNAL_STORAGE` | Direct gallery write on Android 9 and below, where `MediaStore` inserts are not available to third-party apps | `android:maxSdkVersion="28"` |
| `<queries>` for `com.whatsapp`, `com.whatsapp.w4b`, `VIEW video/*`, `SEND image/*` | "Open WhatsApp" button and handing a video to the device player (Android 11+ package visibility) | Visibility only, no data access |
| `FileProvider` (`${applicationId}.fileprovider`) | Sharesheet needs resolvable URIs for app-private files | Paths limited to `cache/` and `files/` |

Nothing else. No `MANAGE_EXTERNAL_STORAGE`, `READ_EXTERNAL_STORAGE`, `READ_MEDIA_*`, contacts,
SMS, notifications, location or analytics.

## 9. Verification performed

| Check | Command | Result |
| --- | --- | --- |
| TypeScript typecheck (app project, incl. unused locals/params) | `npx tsc -p tsconfig.app.json --noEmit --noUnusedLocals --noUnusedParameters` | **0 errors** |
| Repository guards | `npm run verify` | **0 errors, 0 warnings**, 473 keys × 11 locales |
| Unit checks | `npm run test` | **14/14 passed** (error-code coverage, DTO mapping, demo engine, search, Kotlin⇄TS bridge parity, Kotlin⇄web error-code parity, no base64) |
| Production build | `npx ng build` | **success, no warnings** — 574.03 kB raw / 161.72 kB transfer initial |
| Capacitor sync | `npx cap sync android` | **success** — assets copied, plugin list regenerated |
| Runtime render smoke (happy-dom, production bundle, all routes) | see §12 | **pass** — Home, Statuses, Library, Settings, Tools, Create and the preview route render; no console errors; demo label visible |
| Gradle build | `./gradlew assembleDebug` | **not run — no JDK/Android SDK in this environment** |
| Kotlin unit tests | `./gradlew testDebugUnitTest` | **not run** (same reason) |
| Instrumented tests | `./gradlew connectedAndroidTest` | **not run** (no device/emulator) |
| Real folder pick, scan, download, share on a phone | — | **not run** |

**Android versions and devices tested: none.** No emulator or physical device was available.
No compatibility claim is made beyond what the code targets.

## 10. Compatibility matrix (to be filled on a device)

| Android | Expected path | Status |
| --- | --- | --- |
| 10 (API 29) | SAF + `MediaStore` scoped insert | untested |
| 11 (30) | SAF + `MediaStore`, package visibility | untested |
| 12 (31) | same | untested |
| 13 (33) | same, no media permissions needed (SAF) | untested |
| 14 (34) | same, partial photo access irrelevant (SAF) | untested |
| 15 (35) | same, compile/target SDK 35 | untested |

Vendor pickers to include: Pixel/DocumentsUI, Samsung (My Files), Xiaomi/MIUI, Realme/OPPO ColorOS,
Vivo, OnePlus. The two known picker behaviours to record: whether `.Statuses` is selectable, and
whether `ACTION_OPEN_DOCUMENT_TREE` returns a grant for `Android/media/…` at all.

## 11. Known limitations and risks

1. **Kotlin is compiler-unverified.** Expect small first-build fixes (imports, nullability,
   `@PluginMethod` signatures). Cluster sizes, `MediaStore` and `DocumentsContract` usage follow
   documented APIs but have never executed.
2. **Hidden `.Statuses` folder** is not selectable in some pickers; manual import is the fallback
   and is explained in-app, not hidden.
3. **Business + personal** are separate trees; the user picks one folder at a time (the probe
   offers both).
4. Statuses disappear when WhatsApp clears them; no background worker keeps a shadow copy (by
   design — that would be WhatsApp-internal data extraction).
5. Thumbnails live in the app cache with an LRU cap; the cache can be cleared from the plugin API.
6. Bulk download is sequential, not parallel — deliberate, to keep memory flat.
7. Very large videos (>2 GB) are untested; the copy stream is 128 KB buffered but free-space
   checks assume 5 MB headroom.
8. No visual regression suite; theming/RTL were reviewed in the browser only.

## 12. Manual device test plan

Prerequisites: JDK 21, Android SDK 35, `npm run build && npx cap sync && cd android && ./gradlew assembleDebug`.

1. **Install & launch.** App opens, Phase 2 badge visible, no crash.
2. **First run, no folder.** Statuses → "Allow access" state with instructions; Settings shows the
   folder card with "No status folder chosen yet".
3. **Pick the folder.** Choose folder → system picker → navigate `Android/media/com.whatsapp/WhatsApp/Media/.Statuses`
   → Use this folder → Allow. Expect "WhatsApp status folder connected" and a scan result.
4. **No statuses cached.** If the folder is empty, expect the "No statuses yet" copy with Open
   WhatsApp; view a status in WhatsApp, return, Refresh → item appears.
5. **Persistence.** Force-stop the app, relaunch: access is still granted and the scan re-runs
   without re-picking.
6. **Revocation.** Settings → Files → revoke the grant (or *Remove access* in-app) → Statuses shows
   "Folder access was removed"; choosing again recovers.
7. **Images.** Open an image status: full-screen, prev/next, swipe, zoom, details sheet.
8. **Videos.** Open a video status: plays with native controls, seek works, no freeze; a corrupt
   file shows the player fallback instead of a blank screen.
9. **Single download.** Save an image → progress → success toast; file appears in
   `Pictures/HD Status Saver/` in the gallery and in Library → Recent.
10. **Conflict naming.** Save the same status twice (or a second file with the same name) → the new
    file becomes `name (1).jpg`; both play back correctly.
11. **Bulk download.** Select all → Download → per-item progress, per-item results, no duplicate
    rows in Library.
12. **Video download** → `Movies/HD Status Saver/`, plays from the gallery.
13. **Share** → Sharesheet appears, target app receives the file; cancel returns without an error.
14. **Favourite** → appears under Favourites after a restart (SQLite).
15. **Remove from history** → metadata gone, file still in the gallery. **Delete file** → dialog
    warns, gallery copy removed, WhatsApp source untouched.
16. **Stale record.** Delete a saved file via the gallery, open Library → the app detects it and
    offers to remove the record; no crash.
17. **Manual import.** Settings/Statuses → Select files manually → pick 2 files with
    `ACTION_OPEN_DOCUMENT` → they appear with "Using files you selected", scanning is not claimed.
18. **Low storage.** Fill the device to <5 MB free → download fails with "not enough free space",
    nothing half-written is reported as success.
19. **Language.** Switch to Hindi and Urdu: folder instructions, download progress and error copy
    are translated; Urdu flips to RTL.
20. **OEM picker.** Repeat 3 on a Samsung/Xiaomi device; record whether `.Statuses` is visible. If
    not, verify manual import and the localised explanation.
21. **Rotate** the preview and statuses grid mid-scan; no crash, state preserved.
22. **Battery/Airplane mode.** Offline: everything above still works (no network paths).

## 13. Phase 3

Not started. Awaiting approval.
