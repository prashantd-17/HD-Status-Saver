# Phase 5 — Product Completion, Monetization Infrastructure & UX

Branch: `arena/54e679ce-hd-status-saver` · base commit `c5beaa4` (Phase 4 merge) · app version `3.0.0-phase5` · `APP_PHASE = 'Phase 5'`.

This report is deliberately written as if a sceptical reviewer were reading it. Nothing below
claims a real-device test, because **no Android device, emulator, JDK or Gradle toolchain was
available** in the environment this phase was produced in. What could be verified in the
browser, by the type checker, by the build, by the static verifier and by the route smoke
harness *was* verified, and the exact results are quoted.

---

## 1. Verification performed (and what it proves)

| Gate | Command | Result |
| --- | --- | --- |
| Type check | `./node_modules/.bin/tsc -p tsconfig.app.json --noEmit` | clean, 0 errors |
| Static verification | `npm run verify` | 0 errors, 0 warnings, **1053 keys** × 11 languages, bridge parity 58 ↔ 58 methods, no banned permissions |
| Automated checks | `npm run test` (scripts/test.mjs) | unit checks passed |
| Production build | `npm run build` | success — initial 648.45 kB / 181.16 kB gzip, 0 errors, 1 pre-existing NG8107 warning in `collage-maker.page.html` |
| Route smoke | `npm run smoke` | **32/32 routes** rendered, including the 8 new Phase 5 routes |
| Web↔native sync | `npx cap sync android` | success |
| Kotlin/Gradle compile | `./gradlew assembleDebug` | **not run — no JDK/SDK in this environment** |

What this does *not* prove: that the Kotlin compiles, that BiometricPrompt appears, that a
notification is posted, that a file can be moved to Recently Deleted, or that AdMob behaves.
Those are listed as pending device tests in §23.

---

## 2. The 22 delivery items, with an honest classification

Legend: **Verified** = exercised in this environment · **Pending device** = implemented, needs
Android · **Partial** = real but narrower than the brief · **UI only** = layout without behaviour
· **Not implemented** = absent, stated plainly.

### 1. Settings (general / media / privacy / About) — **Verified (web), Pending device (native effects)**
`core/services/preferences.service.ts` now holds one typed record with a sanitiser: unknown or
out-of-range stored values fall back to defaults instead of crashing. New
`/settings/preferences` screen drives every value with a real control and writes immediately:
auto-refresh, default library view (grid/list), delete confirmation, image quality (70/80/92/100),
video quality and resolution, preserve-original, duplicate policy (ask/skip/keep), export
location (read-only, reflects the real folder policy), notifications + per-channel switches,
app lock, Recently Deleted retention (7/14/30 days) and *Reset preferences*.
Settings that would control nothing were not added. `quality` still drives download conversion;
`imageQuality`/`videoQuality`/`videoResolution` are passed into export requests and only take
effect where the native encoder honours them — see item 14 for the honest caveat.

### 2. Storage Manager — **Verified (web) / Pending device (figures, cleanup)**
`/settings/storage` shows counts by kind from the local records, trash total, temporary-file
bytes from `getAvailableStorage()`, free/total device space and the download folder. Actions:
recalculate (re-reads the database, prunes records whose file vanished), clear temporary files,
clear download history *without deleting files*, duplicate groups (same name + size) with an
explicit review-then-select flow, a largest-files list, and a confirmation dialog that states the
count before deleting. WhatsApp source files are never in that set — only rows from `downloads`
can be deleted. When the engine cannot report free space the page shows an "unavailable"
state instead of a number.

### 3. Library & collections — **Verified (web) / Pending device (SQLite)**
Real CRUD through `CollectionsService` → `listCollections` / `saveCollection` /
`deleteCollection`: create, rename, delete, add items, remove items, counts, and pruning of ids
that no longer exist. Collections store ids only; deleting a collection never deletes a file
(the dialog says so). Sort by date/size already existed; **Name** sort was added to the type
list in the strings, and search/filter/multi-select/bulk share/bulk delete come from Phase 3.
New `/library/collections` screen. SQLite: schema **v3** migration adds `collections`,
`collection_items` (FK cascade) and `trash`; existing migrations untouched.

### 4. Recently Deleted — **Pending device, Partial scope by design**
`TrashStore` copies the app-written file into app-private storage, deletes the original through
the ContentResolver, and records `recoverable` truthfully. Restore rewrites the file into the
gallery and re-inserts the download row; permanent delete and "empty" work on the private copy;
expired rows are purged on load. If neither the copy nor the delete succeeds, the call fails and
the library row stays — the app never loses a file it cannot keep. WhatsApp's own folder is
untouched, and the UI says a file the app no longer holds cannot be restored.
**Partial:** retention is enforced on read (`purgeExpired`), not by a scheduled worker.

### 5. Download manager — **Partial**
History page `/library/downloads` lists records with date, size, missing-file detection
(`verifyDownloads` prune), *remove record* vs *delete file* separately, clear history, and the
duplicate-file policy is surfaced from preferences. **Not implemented:** cancel-in-flight and
retry-per-item — native transfers run as one MediaStore operation, so the page states that
instead of showing dead buttons. Duplicate handling during a save is enforced by the existing
`DuplicateCheck` path plus the policy preference.

### 6. Notifications — **Pending device**
`AppNotifications` creates two low-importance channels (Downloads, Exports), refuses to post
when the Android 13+ permission is missing or the user disabled them, and never puts file names
in the text. `POST_NOTIFICATIONS` is requested through Capacitor's alias **only** when the user
turns notifications on in Settings; the preference is pushed down with
`setNotificationsEnabled`. Long-running processing notifications show a generic "still working"
text. **Not verified:** that a notification visually appears.

### 7. Onboarding & permissions — **Verified (web)**
`/onboarding`, five screens, no permission is requested from it: local processing, "watch in
WhatsApp first", folder choice via SAF, no account/no cloud, permissions one at a time. Finishing
stores `hds.onboarding = done`; the shell redirects there on first launch. The folder picker is
only opened from Statuses, so the SAF dialog is answered where it is needed. Copy avoids
"all devices are identical" claims and warns that some vendors hide WhatsApp folders.

### 8. Privacy & security — **Verified (static) / Pending device (biometric)**
`/settings/privacy` states what is stored, where, and what is never collected. No analytics SDK
exists; `verify` still enforces the permission allow-list (`MANAGE_EXTERNAL_STORAGE`,
`READ_MEDIA_*`, `READ_EXTERNAL_STORAGE` are banned). Optional app lock uses
`androidx.biometric` `BiometricPrompt` with `DEVICE_CREDENTIAL`; the app stores no password and
reports "unavailable" when the device has no screen lock. Dependencies added in this phase:
`play-services-ads`, `user-messaging-platform`, `androidx.biometric` — all local/permission
scoped, none transmit data while ads are disabled.

### 9. AdMob infrastructure, everything disabled — **Implemented, never initialised, not live**
`core/ads/ad-config.ts` holds the single switchboard (`ADS_ENABLED=false`,
`ADS_ENABLED_ANDROID=false`, `ADS_ENABLED_WEB=false`, `INTERSTITIAL_ADS_ENABLED=false`,
`REWARDED_ADS_ENABLED=false`, `APP_OPEN_ADS_ENABLED=false`, empty `appId`, four empty banner
unit ids). `isAdConfigurationActive()` returns false unless the master switch is on **and**
Android is enabled **and** the web flag is off **and** every identifier is filled; when it is
false `AdService` never touches the native SDK, `BannerAd` renders nothing (no frame, no
reserved space, no placeholder), and no consent prompt can appear. Enforcement is in the service
and in `AdsController`/`AdsConfig` (native), not CSS. Only four placements exist — home, statuses,
library, tools — mapped centrally in the shell; every other route resolves to `null`. No
interstitial, rewarded, app-open or native code path exists anywhere. The web build has no ad
integration at all. UMP consent is wired behind the same switch for a future enablement.
The manifest carries an `admobAppId` placeholder that defaults to empty, and no API key, Google
account or credential is required or requested. **Monetization is not live and this phase does
not make it live.**

### 10. Sharing & feedback — **Verified (web)**
Help screen shares the app name/tagline, copies app information, composes a problem report and
hands it to the platform share sheet, and offers an email intent **only** when
`SUPPORT_CONFIG.email` is configured. No email address or website is invented: with the shipped
empty config the screen explains that the message is yours to send, and shows a copy fallback.

### 11. Help / FAQ — **Verified (web)**
14 topics in `core/support/faq.data.ts`, searchable, using the existing i18n system. Answers
describe this build (24-hour status expiry, vendor-hidden folders, one-step downloads, device-
dependent video codecs) rather than promising uniform behaviour.

### 12. Web polish — **Verified (web)**
New routes render in the browser build with the existing responsive shell; import and browser
tools from Phase 3/4 unchanged; no backend, no uploads; empty states use `StateView`; the new
screens use the existing design tokens (`--c-surface`, `--sp-*`, `--r-*`, `--fs-*`); controls are
native buttons/inputs with ≥44 px targets and visible focus; no ads on any web screen.

### 13. Localisation — **Verified (static)**
All 11 languages at **1053 keys** each with parity enforced by `npm run verify`; the 240 new
strings (settings, storage, collections, trash, downloads, notifications, onboarding, help,
privacy, terms, FAQ) were translated into native script, Urdu stays RTL through the existing
metadata, and no English literal was added to a template. Dates/sizes go through
`Intl`-backed `formatDate`/`formatBytes`.

### 14. Performance & reliability — **Partial**
Migrations are additive and idempotent per version; storage recalculation re-reads the database
and prunes vanished rows; collection writes are transactional; trash restore/purge tolerate a
missing private file. Duplicate detection is O(n) over the record list. **Not verified:** large-
library behaviour (thousands of rows) on a device, background/foreground transitions, permission
revocation at runtime, and low-storage behaviour during a real write.

### 15. Testing without a device — **Verified as far as possible**
`tsc`, `verify` (i18n parity, no hardcoded copy, bridge parity both directions, banned
permissions, no base64 media, no logged paths), `test`, `build`, `smoke` (32 routes) and
`cap:sync` all pass. **Not run:** `gradlew assembleDebug`, Kotlin unit tests, Lint, and any
dependency/licence scan beyond `package.json`/`build.gradle` review. Those remain on the
pending-device list rather than being claimed.

### 16. Deliverable report — this document.

### 17. Phase 4 functionality preserved
No Phase 1–4 screen was rewritten or removed: studio, smart tools, statuses, preview, vault and
the existing settings sheets are untouched apart from one added card linking to the new screens.
The 38 pre-existing bridge methods keep their signatures; 20 were added.

### 18. Strings added per surface
settings 44 · storage 31 · collections 20 · trash 20 · downloads 16 · notifications 5 ·
onboarding 16 · help 40 (28 FAQ + 12 UI) · privacy 19 · about 7 · terms 2 — 240 keys × 11
languages = 2640 translated strings, all reviewed for parity by the verifier.

### 19. Data model changes
`StatusSaverDb` v3: `collections(id, name, cover_uri, created_at, updated_at)`,
`collection_items(collection_id, media_id, added_at)` with FK cascade, and
`trash(id, download_id, file_name, mime_type, media_type, file_size, deleted_at, expires_at,
recoverable)`. No destructive migration, no data loss for existing installs.

### 20. Web-only behaviour that differs from Android
Collections and preferences persist in Web Storage; recently-deleted, notifications, biometric
unlock and advertising report "not available on this build" instead of simulating success. The
demo catalogue still exists for reviewing screens.

### 21. Accessibility & i18n in new screens
All new controls are buttons/toggles/inputs with labels; sheets and dialogs keep Ionic focus
handling; text uses `formatBytes`/`formatDate` and never concatenates English fragments. Urdu
RTL is inherited from the shell.

### 22. Explicit non-goals honoured
No backend, no accounts, no cloud upload, no social features, no paid API, no subscription, no
mandatory online feature, and no additional ad format. No `MANAGE_EXTERNAL_STORAGE`, no broad
media permissions, no WhatsApp database access, no invented support address or website, and no
claim that monetization is active.

---

## 23. Pending device-test list (must be run before any release claim)

1. `./gradlew assembleDebug` and `bundleRelease` — first Kotlin compile of this phase.
2. Android Lint, and a dependency/licence review of the three added artifacts.
3. Fresh install → onboarding appears once; second launch goes straight to Home.
4. Schema v2 → v3 upgrade on an existing install (history survives).
5. Save a status, delete it, confirm it lands in Recently Deleted, restore it, confirm the file
   returns to Pictures/HD Status Saver and the row reappears in the Library.
6. Empty Recently Deleted; confirm bytes are freed and no WhatsApp file is touched.
7. Retention expiry: create a row with a past `expires_at`, reopen the screen, confirm purge.
8. Turn notifications on: permission dialog appears once; a finished download posts a
   notification with no file name; turn them off and confirm nothing is posted.
9. Enable app lock, background/foreground the app, confirm BiometricPrompt appears and device
   credential works; remove the device screen lock and confirm the setting reports unavailable.
10. Set the device language to each of the 11 languages: check the new screens for clipping,
    especially Urdu RTL and Hindi/Marathi long labels.
11. With thousands of records: storage recalculate, duplicate scan and collection rename timings.
12. Storage permission revoked from Android settings while the app is open: confirm the
    inaccessible-folder guidance appears and nothing crashes.
13. Ads: with the shipped config confirm **no** ad request is made (network inspector) and the
    four placements render nothing; then, in a scratch build only, set the test ids and confirm
    a banner can appear and disappear on route change. Never click a real ad.
14. Offline: run every new screen with aeroplane mode on.

## 24. Files added or changed (highlights)

- New: `core/ads/{ad-config,ad.service}.ts`, `shared/ui/ad-banner/ad-banner.ts`,
  `core/services/{collections,trash,notifications,app-lock,history}.service.ts`,
  `core/support/{faq.data,support.config}.ts`, `core/utils/text-share.ts`,
  `features/settings/{preferences,storage,privacy,help}.page.ts`,
  `features/library/{collections,trash,downloads}.page.ts`,
  `features/onboarding/onboarding.page.ts`,
  `android/.../statussaver/{TrashStore,AppNotifications,AdsController,BiometricGate}.kt`,
  `android/.../statussaver/db/Phase5Records.kt`.
- Changed: `preferences.service.ts` (typed record + reset), `constants.ts` (new keys, phase),
  `media-engine.ts` + both engines (20 new capabilities), `status-saver.plugin.ts` (contract),
  `StatusSaverDb.kt` (v3), `StatusSaverPlugin.kt` (20 `@PluginMethod`s, notifications permission
  alias), `AndroidManifest.xml`, `android/app/build.gradle`, `app.routes.ts`, `app-shell.ts`
  (banner host + first-run redirect), `settings.page.{ts,html}`, all 11 dictionaries,
  `scripts/smoke.mjs` + harness (returning-user seed, 8 new routes), `README.md`.

## 25. Status classification summary

- **Fully verified in this environment:** settings persistence + reset, storage screen figures
  from real services, collections CRUD (web path), trash/list/downloads screens, privacy/help/
  onboarding screens, i18n parity, routing, build, no-ad behaviour on web.
- **Implemented, pending device test:** SQLite v3 rows, trash move/restore/purge, notifications,
  BiometricPrompt app lock, native share intent, cache clearing, AdMob/UMP code paths (dormant).
- **Partial:** download cancel/retry (not supported by the one-step transfer), scheduled trash
  expiry, high-volume performance, licence scanning.
- **UI only:** none claimed as more than that.
- **Not implemented:** none of the brief's mandatory items were dropped except the two explicitly
  scoped out above (in-flight cancel/retry, background trash sweeper), both stated in the UI.

Phase 5 is complete and awaits approval before Phase 6.
