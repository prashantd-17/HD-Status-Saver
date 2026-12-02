# Production-readiness report — 1.0.0

Everything below was produced in this repository, in this environment, on 2026-12-02.
Anything that could only be checked on a phone is listed in
[§8 Device checklist](#8-device-checklist-still-open) and **is not claimed as verified**.

---

## 1. Defect report

| # | Defect (as seen on device) | Root cause | Status |
|---|---|---|---|
| **D-01** | "Skip to main content" sits on top of the header on **every** screen | The link was revealed by `:focus-visible` alone (`_base.scss`). Android's WebView focuses the first focusable element in the document on load — the skip link — so it matched `:focus-visible` immediately, for every user, on every launch. | **Fixed** — reveal is now gated on a keyboard-modality flag (`html.is-keyboard`), set by a real `Tab` press and cleared by any pointer/touch input. The link stays in the DOM, keeps its `href="#main-content"` and stays screen-reader reachable. |
| **D-02** | Thick, doubled dark borders around media cards, chips and tool tiles after tapping | Two ring systems were live at once: the global `:focus-visible` outline **and** a component outline (`media-tile` had a transparent 2px outline for selection *plus* a focus outline on the child button; `nav-item`, `_studio`, `media-preview` hard-coded `2px`). Android leaves the tapped element focused, so both painted. | **Fixed** — one technique (`outline`, width/offset from `--focus-width`/`--focus-offset`), selection on a media tile is now an **inset** shadow instead of a second outline, and every hard-coded `outline: 2px` was removed (enforced by gate `ui`). |
| **D-03** | Status icons over the app header / unreadable bar in dark mode | `targetSdk 35` enforces edge-to-edge, so the WebView draws under the system bars. The header had no `env(safe-area-inset-top)` padding, and nothing ever told Android to flip the icon brightness — the bars kept the launch theme's colour while the app switched to dark. | **Fixed** — header reserves the top inset; `setSystemBars()` on the first-party plugin repaints both bars and flips `LIGHT_STATUS_BAR` / `LIGHT_NAVIGATION_BAR` from the **resolved app theme** (not the OS setting); both `values/` and `values-night/` themes declare the transparent-bar + icon mode for the splash→app handover. |
| **D-04** | Labels cut off at the right edge; horizontal scroll with no affordance; filters unreadable at 320px | `.tools__chips` was a full-bleed scroller with no trailing space (last chip half-clipped). `.segmented` used `flex: 1 0 auto` + `white-space: nowrap`, so five filters could not shrink and were clipped instead of wrapping. | **Fixed** — chips strip gets trailing space, scroll padding, snap points and contained overscroll; segmented controls wrap below 420px. |
| **D-05** | Product labelled "Demo build · Phase 2" while the app is at 1.0.0 | A hard-coded footer line in `home.page.html` rendered `common.demoBuild` · `common.phase` unconditionally, and there were **three** version/phase literals (`APP_VERSION`, `APP_PHASE = 'Phase 6'`, `settings.versionValue = '1.0.0 · Phase 1'`). | **Fixed** — no stage labels anywhere (5 dead keys removed from all 11 dictionaries); the footer renders the version on device and the demo disclaimer only in a browser, branching on `engine.isNative`, not a build flag. |
| **D-06** | Settings → About promised "Phase 2" work and "editing tools arrive in the next release" | `settings.phaseNote` was still rendered on the About card. | **Fixed** — replaced with the version plus the already-translated "no account, no upload" statement. |

---

## 2. What changed, file by file

| File | Change |
|---|---|
| `src/styles/_base.scss` | Skip link gated on `html.is-keyboard`; hidden state is `opacity:0` + `pointer-events:none`; one focus rule using tokens; `.page` respects left/right safe areas. |
| `src/styles/_tokens.scss` | Added `--focus-width`, `--focus-offset` (the only place focus geometry exists). |
| `src/app/layout/app-shell.ts` | Tracks keyboard modality (`Tab` → on, pointer/touch → off); constructs `SystemBarsService`. |
| `src/app/layout/top-bar/top-bar.scss` | `min-block-size: calc(--topbar-h + env(safe-area-inset-top))`, top inset padding, safe-area side gutters. |
| `src/app/shared/ui/media-tile/media-tile.scss` | Selection = inset ring; focus = single outline from tokens; select-dot ring no longer doubled. |
| `src/app/shared/ui/segmented/segmented.scss` | Wraps below 420px instead of clipping. |
| `src/app/features/tools/tools.page.scss` | Scroll affordance: trailing space, `scroll-padding-inline`, snap, `overscroll-behavior-x: contain`. |
| `src/app/layout/nav-item/nav-item.scss`, `src/styles/_studio.scss`, `src/app/features/preview/media-preview.page.scss` | Hard-coded outline widths → `var(--focus-width)`. |
| `src/app/core/services/system-bars.service.ts` | **New.** Drives bar appearance from `ThemeService.resolved()`; inert on web; no new dependency. |
| `src/app/core/native/status-saver.plugin.ts` | Contract for `setSystemBars({ light })`. |
| `…/plugins/statussaver/StatusSaverPlugin.kt` | `@PluginMethod setSystemBars` — transparent bars + theme-correct icon flags (platform APIs only, `M`/`O` guarded). |
| `android/app/src/main/res/values/styles.xml`, `values-night/styles.xml` | Single `AppTheme.NoActionBar` definition per variant, transparent bars, `windowLightStatusBar` / `windowLightNavigationBar`. |
| `src/app/core/constants.ts` | `APP_PHASE` deleted; one version source, documented. |
| `src/app/features/settings/{settings.page.ts,settings.page.html,help.page.ts}` | No phase signal/pill; About note and version rows read `APP_VERSION`. |
| `src/app/features/home/{home.page.ts,home.page.html}` | Engine-aware footer. |
| `src/app/i18n/translations/*.ts` (11) | Removed 5 dead keys (`common.phase`, `settings.versionValue`, `settings.phaseNote`, `statuses.stateDemo`, `statuses.stateDemoHint`); `dialog.whatsNewTitle` is now each file's own translated "What's new". 1048 keys, all 11 languages in parity. |
| `scripts/tests/ui.test.ts` | **New.** 17 UI-contract gates (below). |
| `scripts/test.mjs` | Runs the UI contracts with the other suites. |

### Gates added (`scripts/tests/ui.test.ts`)

Skip link is keyboard-gated and still focusable · keyboard flag set only by `Tab` · `#main-content` target exists · focus geometry is tokenised · no component hard-codes an outline width · media tile has exactly one ring · top bar reserves the status inset · bottom nav/shell reserve the gesture inset · no `100vw` · scrollers have affordance and wrap when they cannot · `setSystemBars` exists in Kotlin, contract and service and is theme-driven · both theme variants define `AppTheme.NoActionBar` once with transparent bars · no `Phase N` in any dictionary · one version source · "Demo build" cannot reach Android · native engine is chosen whenever the plugin exists · unavailable tools keep their label.

---

## 3. Feature audit (evidence-based)

Legend — **V** verified in this environment (build/tests/assets) · **U** implemented, unverified on a device · **P** partial · **UI** screen only · **D** demo/simulated · **N** not implemented.

| Area | What it is | Class | Evidence (file / path) |
|---|---|---|---|
| Status scan | SAF tree → `ContentResolver` query, images + video, dedupe by name+mtime | U | `StatusScanner.kt`, `TreeEnumerator.kt` |
| Folder permission | `ACTION_OPEN_DOCUMENT_TREE` + `takePersistableUriPermission`, grant persisted in prefs | U | `FolderGrants.kt`, `FolderProbe.kt` |
| Revoke / regrant | `revokeFolderAccess`, re-verify on resume | U | `StatusSaverPlugin.kt`, `native-media.engine.ts` |
| Thumbnails | Disk cache with size/age bounds | U | `ThumbnailCache.kt` |
| Preview | In-app image/video preview, guarded URIs | U | `media-preview.page.*`, `MediaUriGuard.kt` |
| Save to gallery | MediaStore insert, batch with progress events, collision-safe names | U | `DownloadEngine.kt`, `FileNamePolicy.kt` |
| Duplicate detection | Existing-name + content hash check before insert | U | `DownloadEngine.kt` |
| History / library records | SQLite (`db/`), verified/prune pass | U | `db/`, `StatusSaverPlugin.kt`, `library.page.*` |
| Sharing | Android share sheet via FileProvider | U | `ShareHelper.kt` |
| Photo editor (crop, rotate, flip, filters, brightness/contrast/saturation, resize, compress, format) | Canvas + `createImageBitmap`, exported through native `CreationExport` | U | `src/app/features/studio/photo-editor/*`, `CreationExport.kt` |
| Video trim | Lossless `MediaExtractor` → `MediaMuxer` copy of the range | U | `VideoStudio.kt:25` |
| Video compress | `MediaCodec` decode-to-surface + hardware re-encode | U | `VideoStudio.kt:28` |
| Audio in trim | Copied track, kept unless muted; mute = video-only mux | U | `VideoStudio.kt` |
| Frame capture | `MediaMetadataRetriever` → JPEG | U | `VideoStudio.kt:32` |
| Collage / quote / meme / status creator | Canvas composition, native export | U | `studio/collage-maker/*`, `creation-export` |
| Video merge, GIF, downloader/import | **Built in v1.1.0-preview.1** — see `docs/FEATURE-COMPLETION-23-TOOLS.md` | U | `VideoStudio.kt` (merge/GIF), `GifEncoder.kt`, `/smart/import`, share intents in `AndroidManifest.xml` |
| Smart search | **Built in v1.1.0-preview.1** — deterministic field search over real Library/status items + stored OCR text | U | `core/smart/search-index.ts`, `/smart/search` |
| Private vault | **Built in v1.1.0-preview.1** — AES-256-GCM + Android Keystore key, PBKDF2 PIN verifier, biometric after PIN, auto-lock | U | `VaultStore.kt`, `/smart/vault` |
| Storage manager | Native `StorageStats.kt` + library/storage screen (breakdown + cleanup), partial vs. full manager | P | `StorageStats.kt`, `settings/storage` |
| OCR | **Real on-device ML Kit**, bundled models: **Latin + Devanagari only** (English and Devanagari-script languages). Other scripts fall back to no text, and the UI says so | U | `OcrEngine.kt:15-62`, `com.google.mlkit:text-recognition(-devanagari):16.0.1` |
| Captions / descriptions / hashtags | **Templates, not generative AI** — deterministic assembly from a curated bank, offline, no model | U | `caption-engine.ts`, `text-data.ts`, `hashtag-engine.ts` |
| Enhancement | Classical filters (levels/contrast/sharpen), no learned model | U | `enhance.ts` |
| Background removal | **Classical matting**, not AI segmentation: border colour sampling, connected-region mask, feather/shrink. Page states its limits (hair, glass, busy backgrounds) | U | `matte.ts:1-16` |
| Media info | Container/stream metadata from native reader + `MediaFacts` | U | `MediaInfoReader.kt`, `media-facts.ts` |
| Status assistant | Local rules/templates over the catalogue | U | `smart-media.service.ts` |
| Ads | Compiled in, **switched off** for the initial release | V | `AdsController.kt`, `ads-config.ts`, gate `security` |

Nothing in the table is claimed as "verified" on a device. The `U` rows are implemented and
reach the build, but only a phone can prove the MediaStore/SAF/MediaCodec paths behave.

---

## 4. Engine and asset pipeline

| Step | Result |
|---|---|
| Angular source → prod build | `npm run build` ✓ — initial total **651.70 kB** (182.48 kB transfer), generated 2026-12-02T10:16:44Z |
| `webDir` | `capacitor.config.ts` → `browser` (matches `ng build` output) |
| `npx cap sync android` | ✓ copied web assets, wrote `capacitor.config.json`, updated plugins |
| Latest `index.html` in assets | `android/app/src/main/assets/public/index.html`, 24 364 bytes, refs `main-HEEKZZBK.js` |
| New CSS reaches the APK | `assets/public/styles-AWBLMDKM.css` contains `is-keyboard`, `--focus-width`, `env(safe-area-inset-top` |
| Fonts / icons / images | Self-hosted `@fontsource/*` (11 script families) + inline SVG sprite; no remote URLs in the bundle |
| Translation bundles | All 11 dictionaries compiled into the bundle (1048 keys each, parity gate green) |
| Engine selection | `NativeMediaEngine.isAvailable() ? NativeMediaEngine : DemoMediaEngine` — Android **cannot** silently fall back; gate `ui` asserts the expression |
| Native plugin registration | `StatusSaverPlugin` registered in `MainActivity`; same name on both sides |

### Developer-only diagnostic

The honest answer today: **an engine/plugin diagnostic is not yet surfaced in the UI.** The
information exists (`engineInfo()`, `Capacitor.isPluginAvailable('StatusSaver')`) and the
matrix above proves the selection logic, but no screen exposes it. It is on the open list
(§8), deliberately not faked for this report.

---

## 5. Honesty audit

| String family | Before | Now |
|---|---|---|
| `common.phase` ("Phase 2") | Rendered on Home and Settings | **Deleted** (11 dictionaries) |
| `settings.versionValue` ("1.0.0 · Phase 1") | Shipped, unused | **Deleted** |
| `settings.phaseNote` ("Phase 2: … next release") | Rendered on About | **Deleted**, replaced by a true statement |
| `dialog.whatsNewTitle` ("What's new in Phase 1") | Rendered in the dialog | Now each language's own "What's new" |
| `statuses.stateDemoHint` ("Phase 1 uses mock media…") | Shipped, unused | **Deleted** |
| `common.demoBuild` on Home | Shown on Android | Browser-only branch (`!engine.isNative`) |
| Tool landscape | `soon` tools had no explanation | `studio.toolSoon` badge on catalogue, create studio and tool detail; `tools.data.ts` carries the status per tool |

Version: `APP_VERSION` in `src/app/core/constants.ts` is the only literal; the gate fails if a
second `'1.0.0'` appears anywhere in `src/app`.

---

## 6. Automated results (this run)

```
node scripts/verify.mjs   → 1048 keys · 0 errors · 0 warnings · ✓
node scripts/test.mjs     → release gates 15 · security gates 14 · ui contracts 17 · unit ✓
npm run build             → ✓ 651.70 kB initial, no errors (1 pre-existing NG8107 warning)
npm run smoke             → ✓ every route rendered
npx cap sync android      → ✓ assets + plugin config updated
```

`npm run verify` = verify + tests, so it covers all of the above except build/smoke.

---

## 7. Android build

**Run in CI, green.** No JDK or Android SDK exists in this environment, so `gradlew` cannot
execute here and no APK can be produced on this machine; the Gradle build runs on the GitHub
runner (`.github/workflows/android-apk.yml`). The tag `v1.0.0-preview.10` (commit `a72e7cb`)
produced run [46859935967](https://github.com/prashantd-17/HD-Status-Saver/actions/runs/46859935967),
**conclusion: success**, 7m — type-check, translations and unit/release/security/ui gates, web
bundle, `cap sync`, ephemeral keystore, `assembleDebug`, signed R8 `assembleRelease`, artefact
verification, upload and attach. This is what proves the Kotlin `setSystemBars` and the new
theme resources compile.

| Artefact | Size |
|---|---|
| `hd-status-saver-a72e7cb-debug.apk` | 57 825 537 B (55.1 MB) |
| `hd-status-saver-a72e7cb-release.apk` | 52 222 449 B (49.8 MB) |
| `SHA256SUMS.txt` | checksums for both |

Release page (direct download, open on the phone):
`https://github.com/prashantd-17/HD-Status-Saver/releases/tag/v1.0.0-preview.10`

Local paths after a local build: `android/app/build/outputs/apk/debug/app-debug.apk` and
`android/app/build/outputs/apk/release/app-release.apk`; CI artefact name `hd-status-saver-apks`.

The Android change in this pass is theme-only plus one plugin method: `setSystemBars` uses
platform APIs guarded by `SDK_INT`, so no new dependency, permission, provider or manifest
entry is introduced. The release build still signs with the per-run throwaway keystore, so it
installs but cannot update over a build signed with a different key.

---

## 8. Device checklist (still open)

These are the acceptance items a phone must confirm — none of them is claimed here.

1. Skip link: absent on launch and after any tap; appears on `Tab` with a hardware keyboard; "Skip to main content" moves focus to `<main>`.
2. Focus: tapping a media tile, chip, nav item or tool tile shows **no** ring; keyboard traversal shows exactly one 2px ring.
3. Status bar: header clear of the clock/battery on a notched device; icons legible in light **and** dark; gesture pill visible; same in landscape.
4. Widths 320 / 360 / 375 / 393 / 412 / tablet / desktop: no horizontal page scroll, no clipped labels, filter rows wrap, chip strip scrolls with visible affordance.
5. RTL (اردو): layout mirrors, no clipped strings, skip link and top bar insets still correct.
6. Light/dark and small/default/large text scale on Home, Statuses, Create, Library, Tools, Settings, Onboarding, studio and smart-tool screens, preview, collections, recently deleted, download history.
7. Core pipeline on a real WhatsApp folder: grant → scan → thumbnail → preview → save to gallery → duplicate refused → share → history → revoke → re-grant.
8. Studio: trim, compress, frame capture, photo export, collage export on a real video/photo.
9. OCR on an English and a Devanagari image; confirm the stated script limit.
10. Ads remain off; no network calls from the core flows.

---

## 9. Known limitations (unchanged and new)

- No APK built in this environment (no JDK/SDK) — CI only.
- Device behaviour of D-01…D-06 is designed and gated statically, **not** observed on a phone.
- Engine/plugin diagnostic UI not built yet (§4).
- ~~Video merge, GIF export, downloader, smart search not implemented~~ — implemented in v1.1.0-preview.1 (§10); still device-unverified.
- Background removal is classical matting; OCR supports Latin + Devanagari only; captions/hashtags are templates. This is stated in the UI, not hidden.
- `settings.versionValue`-style dead keys are gone, but other unused keys may remain (harmless, parity-gated).
- Pre-existing, accepted: NG8107 in `collage-maker.page.html`, English route titles, CI "debug APK declares debuggable" warning, `flatDir`/`aaptOptions` deprecations.

---

## 10. Addendum — v1.1.0-preview.1 (this branch)

Implemented since the 1.0.0 report above, all items class **U** (implemented, not yet
device-verified) unless noted:

- All 23 catalogue tools `status: 'ready'` and routed; `toolSoon`/"Coming Soon" removed
  from every page and replaced by a permanent UI gate (`scripts/tests/ui.test.ts`).
- Smart Search (`/smart/search`), Private Vault (`/smart/vault`, AES-256-GCM,
  Keystore key, PBKDF2 verifier), lawful Import (`/smart/import`, share-intent intake),
  video Merge / GIF / Convert studio modes with cooperative cancellation.
- Share-sheet integration: `SEND`/`SEND_MULTIPLE` image/video filters (cold + warm),
  validated by `MediaUriGuard`, saved through the verified pipeline.
- Fixed `StatusSaverDb.onCreate` to run migrations 1..3 on fresh installs.
- Settings feedback/share are real (system share sheet; there is no backend).
- New unit gates: search scoring, Indic/Arabic tokenisation, GIF89a loop behaviour,
  TS↔Kotlin bridge parity, vault crypto contract (`scripts/tests/search.test.ts`).
- Automated results for this tag: `docs/TESTING-REPORT.md`. Device checklist now has
  30 items (`docs/QA-CHECKLIST.md`). Android CI on tag `v1.1.0-preview.5` is GREEN:
  debug + signed release APKs are on the GitHub Release. This environment still has no
  JDK/SDK, so no local Gradle build was run; APKs are delivered via the Release (the
  asset host is unreachable from the sandbox), not inside the source ZIP.
