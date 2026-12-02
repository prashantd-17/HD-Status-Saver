# Phase 6 report — final engineering, brand identity, QA and release preparation

**Product** HD Status Saver · **Tagline** Save. Create. Share.
**Application ID** `app.hdstatussaver` · **Version** 1.0.0 (versionCode 1)
**Branch** `arena/6a979c8a-hd-status-saver` (from `main` @ `afbc24b`)
**Date** 2026-12-02

---

## 0. What this environment can and cannot do — read first

Everything below is either **measured in this repository** or explicitly marked as not done.
There is no JDK, no Gradle, no Android SDK, no `adb`, no emulator and no browser in this
build environment, which has two consequences that no amount of work can paper over:

| Deliverable | Status here | Why |
| --- | --- | --- |
| Kotlin compilation | **Not run** | no JDK / Gradle / Android SDK |
| Debug APK, release APK, release AAB | **Not generated** | same |
| Emulator test run, instrumentation tests | **Not run** | no emulator, no SDK |
| Physical-device validation | **Not done** | no device; never claimed |
| Browser/Lighthouse run | **Not run** | no browser; contrast and layout checked statically |
| Web production build, i18n gates, unit checks, route smoke | **Run and green** | Node only |

So the honest release statement for this phase is: *the code, the branding, the packaging
configuration and the automated gates are complete and verified; the binary artefacts and
device/emulator test passes are pending a machine with the Android toolchain.* Section 9
lists exactly what ran, section 15 classifies every feature with that in mind.

---

## 1. Brand identity

### 1.1 The concept

Three elements, one gesture: **a status ring that opens**, with a **bookmark** inside it and
a **sage spark** in the opening — "a status you can take something out of, and make
something new with".

| Direction | Verdict |
| --- | --- |
| **A — open ring + bookmark + spark** | **Adopted.** Distinct silhouette, three meanings, survives 24 px |
| B — polaroid frame + leaf | Rejected: muddy below 48 px, reads as a generic photo app |
| C — two-tone ring + spark | Rejected: attractive but generic; no "saved" cue |

Both rejected directions are preserved in `brand/_concepts/` for the design record. No
stock assets, no traced logos, no AI imagery, no gradient, no download arrow, and nothing
WhatsApp-owned is used as identity — the relationship to WhatsApp is explained in the UI
copy, not borrowed into the mark.

### 1.2 Construction

A 1024 × 1024 canvas; ring radius 318 with a **104 px stroke (10.2 %)**, a 46° opening whose
two ends are cut by *parallel* lines (not radial — radial cuts looked chopped at full size),
a 168 × 244 bookmark with a rounded body and a deep notch, and an 8-point spark at polar
(−45°, r = 318) that sits exactly in the opening. Full parameter table: `docs/BRAND.md` §2.

Everything comes from one Python source (`brand/build/`): `brand_config.py` holds numbers,
`geometry.py` derives the band and the spark, `svg_source.py` writes the SVGs, and
`build_assets.py` rasterises with Pillow. Rerunning the generator cannot desynchronise the
launcher icon from the in-app mark, because they are the same numbers.

The first generated ring used round arc caps and read as a dumbbell; the second used radial
cuts and left a sliver at each end. The shipped geometry is a **filled band** (outer arc →
cut line → inner arc → cut line), which removed both artefacts and made the SVG and the
raster pixel-equivalent. This is why the final assets were reviewed as rendered PNGs, not
only as SVG source.

### 1.3 Palette (measured)

| Token | Hex | Role | Contrast |
| --- | --- | --- | --- |
| Forest | `#183B35` | primary surface, icon tile | ivory on forest 11.19:1 |
| Night | `#0E1512` | dark surface | ivory on night 16.92:1 |
| Ivory | `#F5F5F0` | mark, splash, paper | forest on ivory 11.19:1 |
| Moss | `#416B55` | secondary ink | moss on ivory 5.55:1 |
| Sage | `#A9C7AD` | the spark only | sage on forest 6.68:1 |
| Charcoal | `#141A17` | body text | charcoal on ivory 16.14:1 |

Phase 6 also discovered and fixed a one-channel mismatch: the WebView background, the
browser `theme-color` and the splash were `#F4F4EF` while the design token `--paper-100` is
`#F5F5F0`. They are now a single ivory — no second near-white in the product.

### 1.4 Delivered variants

Full colour on tile, transparent (ivory), light-background (forest + moss spark),
dark-background (ivory + sage), monochrome, and a horizontal lockup with the name and
tagline — each as editable SVG plus PNG where raster is needed. Inventory: `docs/BRAND.md` §7.

---

## 2. Android icon and splash

### 2.1 Launcher icon

| Asset | Sizes | Notes |
| --- | --- | --- |
| `mipmap-*/ic_launcher.png` | 48 / 72 / 96 / 144 / 192 | full tile (forest, radius 22.6 %) |
| `mipmap-*/ic_launcher_round.png` | same | circular mask |
| `mipmap-*/ic_launcher_foreground.png` | 108 / 162 / 216 / 324 / 432 | 108 dp grid, mark at 0.62 inside the 66 dp safe zone |
| `drawable/ic_launcher_monochrome.png` | 512 | Android 13 themed icons |
| `values/ic_launcher_background.xml` | — | `#183B35` (was `#FFFFFF`) |

The adaptive-icon XML in `mipmap-anydpi-v26/` now declares `<background>`, `<foreground>`
**and** `<monochrome>`. Before this phase it had a white background, no monochrome layer,
and pointed at the Phase 1 foreground.

At the launcher sizes the optical check is: ring stroke ≈ 10 % of the canvas (≈ 2.4 px at
24 px, ≈ 4.8 px at 48 px), bookmark is a solid block, spark is a solid polygon — nothing in
the mark drops below the stroke width. Because 48 px loses the spark's points, the generator
applies a **small-size optical correction** (thicker ring, 18 % larger spark) for icons
≤ 96 px, which is what the mdpi/hdpi/xhdpi launchers get.

### 2.2 Splash

- **Android 12+**: `values-v31/styles.xml` hands the system splash the brand surface
  (`@color/splash_background` = ivory, `#0E1512` at night) and `@drawable/ic_splash_mark` as
  the animated icon — the platform draws it, so there is no stretched bitmap and no fake
  progress bar.
- **Android 11 and below**: `@drawable/splash` with a full set of density **and** orientation
  qualifiers (`drawable-{port,land}[-night]-{mdpi…xxxhdpi}`), the layout Capacitor's launch
  screen expects with `CENTER_CROP`.
- **Memory**: the previous single `splash.png` was 2732 × 2732, i.e. ~30 MB decoded on every
  cold start. The shipped set maxes out at 1920 px on the long edge (≈ 10 MB worst case) and
  the mark itself is a 512 px drawable. This is a real launch-time improvement, not a
  cosmetic one.
- **Capacitor**: `androidSplashResourceName: 'splash'`, `launchShowDuration 500`,
  `launchAutoHide`, `launchFadeOutDuration 180`, `showSpinner: false`, background `#F5F5F0`.
  Dark mode is handled by resource qualifiers, not by a timer.
- The night bitmaps show the forest tile on the night surface, so the mark stays legible in
  both themes.

---

## 3. Web / PWA branding

- Icons: `public/icons/app-icon-192.png`, `app-icon-512.png`, `app-icon-maskable-512.png`
  (74 % mark scale for the maskable safe zone), `app-icon.svg` (vector, generated from the
  same source — the Phase 1 placeholder SVG is gone), `public/apple-touch-icon.png`,
  `public/favicon.png` and a multi-size `public/favicon.ico`.
- `public/manifest.webmanifest`: name/short name, description, `id`, `start_url`, `scope`,
  `display: standalone`, `theme_color #183B35`, `background_color #F5F5F0`, four icon
  entries including a maskable and an SVG one.
- `src/index.html`: SVG + PNG favicons, shortcut icon, apple-touch-icon, `mask-icon` with
  the forest tint, manifest link, `theme-color` for light/dark, Open Graph and Twitter card
  metadata, application name.
- The Angular boot placeholder (`#boot`) now renders the real logo inline instead of a plain
  green square, so first paint is already on-brand and needs no network request.
- Vector-first: every icon that can be SVG is SVG; PNGs exist only where a platform demands
  raster (launcher, favicon.ico, maskable, apple-touch).

---

## 4. Integration

| Surface | Before | Now |
| --- | --- | --- |
| Top bar (mobile) | `HD` monogram on a green rounded box | `hds-brand-mark` (tile, 30 px) |
| Side nav / rail | `HD` monogram (34 px) | `hds-brand-mark` (34 px) |
| Settings → About | `HD` monogram (44 px) | `hds-brand-mark` (44 px) |
| Boot placeholder | flat green square | inline brand logo |
| Launcher icon | Phase 1 placeholder | brand adaptive icon at 5 densities + monochrome |
| Splash | stale bitmaps in density folders | brand splash, all qualifiers, light + dark |
| Favicon / PWA icons | Phase 1 placeholder SVG | brand SVG + PNG set |
| Browser metadata | title only | + description, OG/Twitter card, mask-icon, theme colours |

The new `hds-brand-mark` component (`src/app/shared/ui/brand-mark/brand-mark.ts`) is inline
SVG generated from the same geometry, with three tones (`tile`, `ink`, `monochrome`) and a
`size` input. It replaced `APP_BRAND_SHORT` entirely; the placeholder constant is deleted.
No layout, spacing, type scale or colour token of the Phase 1 design system was redesigned —
only the mark slot changed, and the three containers kept their dimensions.

---

## 5. Engineering audit

Method: full-text scans for `TODO/FIXME`, empty handlers, `console.*`, remote fetches,
Base64 media, duplicate service classes, orphan routes; file-by-file review of the Android
manifest, resources, Gradle configuration and Kotlin entry points; plus the automated gates
in §9 (which include the cross-language contracts from earlier phases). No module was
rewritten and nothing was removed to make the audit pass.

### 5.1 Defects found and fixed

| # | Defect | Impact if shipped | Fix |
| --- | --- | --- | --- |
| 1 | `AndroidManifest.xml`: `allowBackup`, `icon`, `label`, `roundIcon`, `supportsRtl`, `theme` were stray text after a `<meta-data/>` inside `<application>` — never parsed | No app label, no launcher icon, default theme, RTL support off | Attributes restored on the `<application>` tag; AdMob meta-data is a proper child |
| 2 | `values/styles.xml` referenced `@color/colorPrimary`/`colorPrimaryDark`/`colorAccent`, but no `values/colors.xml` existed | Resource-linking failure — the Android build would not compile | `values/colors.xml` added with brand values + `splash_background` |
| 3 | Stale Phase 1 splash bitmaps in `drawable-port-*`/`drawable-land-*` | Old placeholder splash shown on every phone (density qualifiers win) | Regenerated for all density/orientation/night qualifiers |
| 4 | Adaptive icon: white background, no `<monochrome>` | Off-brand icon, no Android 13 themed icon | Forest background + monochrome layer |
| 5 | `public/icons/app-icon.svg` was the Phase 1 placeholder | Placeholder favicon in browsers | Replaced with the generated brand SVG |
| 6 | `/settings/about` loaded the Help page with no About context | "About" opened a page titled Help, scrolled to the top | Route carries `data.focus='about'`; page retitles itself and scrolls to the About card |
| 7 | Unused component imports in the preferences page (`AppIcon`, `Button`) | NG8113 build warnings | Removed |
| 8 | `@angular/forms` declared but never imported | Dead dependency in every install | Removed |
| 9 | Single 2732² splash bitmap | ~30 MB bitmap decode on cold start | Per-density/orientation set, max 1920 px |
| 10 | No crash handling anywhere | A failure in one action could kill the shell with no trace | Angular `GlobalErrorHandler` (bounded on-device ring buffer, no network) + Kotlin uncaught-exception log in app-private storage |
| 11 | Release build had `minifyEnabled false` | Bloated APK/AAB, no shrinking | R8 + `shrinkResources` with reviewed keep rules |
| 12 | `versionName "1.0"`, `package.json` `3.0.0-phase5`, `APP_PHASE 'Phase 5'`, description still said "Phase 2" | Inconsistent versions in About, store listing and package | All aligned to 1.0.0 / Phase 6 |
| 13 | WebView background, `theme-color` and splash used `#F4F4EF` while `--paper-100` is `#F5F5F0` | A second near-white on every launch | Aligned to `#F5F5F0` |
| 14 | `HD` monogram in three surfaces | Placeholder branding in a release build | Replaced by the logo component; constant deleted |
| 15 | Debug and release shared an application ID with no separation | A debug install could overwrite a user's library | Debug gets `.debug` + `-debug`; documented |

### 5.2 Checked and found sound (no change made)

- No `TODO`/`FIXME`/`HACK` markers in `src/` or the Kotlin sources.
- No `console.*` in production paths beyond three deliberate bootstrap/i18n diagnostics.
- Every route resolves to an existing lazy chunk (34 routes verified by smoke).
- No duplicate services: 19 services, one responsibility each, no overlapping exports.
- No remote `fetch` anywhere: the three call sites load `blob:`/app-internal URLs only.
- No Base64 for media across the bridge (asserted by a unit check on both languages).
- Kotlin logging is warnings-only and content-aware (`logVolumes()` logs a count, with a
  comment saying why paths are omitted).
- FileProvider exposes `cache-path` and `files-path` only; status media is shared by URI
  grant, never by copying into a public directory.

### 5.3 Known issues left in place (documented, not hidden)

| Item | Classification | Note |
| --- | --- | --- |
| Browser/route titles are English only (27 static `title:` strings) | Partially implemented | Translating them needs 27 × 10 human strings; inventing them would be fabrication. Needs translator input, then a `TitleStrategy`. |
| `NG8107` optional-chain warning in `collage-maker.page.html` | Cosmetic | Deliberate defensive `?.` on a signal; harmless. |
| Kotlin unit + instrumentation tests unexecuted | Implemented, unverified | `FileNamePolicyTest`, `MediaClassifierTest`, `StatusSaverDbTest`, `StatusSaverPluginShapeTest` exist and need a JDK/SDK. |
| R8 rules unverified by a real build | Implemented, unverified | Keep rules cover the reflective surfaces; only a build can prove it. |

---

## 6. Workflows A–E

Verified at the level this environment allows (logic + render), with the device-only steps
left explicitly open. No workflow is claimed as passed end-to-end on a device.

| Flow | What is verified here | Evidence | Still needs a device |
| --- | --- | --- | --- |
| **A** status → save → library → share | DTO → view-model mapping, download record mapping, search, demo engine honesty (never claims a write), route rendering of `/statuses`, `/library`, `/library/downloads` | `engine.test.ts` (mapping, demo scan/download, search), smoke | SAF folder grant, MediaStore write, gallery visibility, Sharesheet |
| **B** studio edit → undo/redo → export → reopen → share | All nine studio routes boot and render; export pipeline compiled and unit-checked where pure | smoke (9 routes), build | Canvas/codec behaviour, undo history on device, exported file validity |
| **C** smart tools → preview → copy/save/export | 17 checks over real pixels: captions (determinism, categories, Devanagari/Urdu fallback), hashtags (slug/dedupe/native script), perceptual hash (identical vs different, sha256 vector), enhance filters (never mutate source), matte (solid background removed, subject kept), facts/EXIF, OCR script support | `smart.test.ts` | Real ML Kit OCR on device, clipboard, matte on 12 MP photos |
| **D** save → favourite → collection → search → delete → restore → DB consistency | Favourites determinism, search matching, trash/collections routes render | `engine.test.ts`, smoke | SQLite migration and file/DB consistency after delete+restore (`StatusSaverDbTest` is written but not run) |
| **E** settings → persist across restart | Settings/preferences/storage/privacy/help/about routes render; preference keys and defaults are type-checked | smoke, tsc | Actual persistence across a process restart, theme and language after relaunch |

---

## 7. Performance

| Area | Finding / action |
| --- | --- |
| Bundle | 650.36 kB initial (182.04 kB transfer) — every feature is lazy-loaded; the shell is the only eager chunk. Budgets: warn 900 kB, error 1.6 MB, enforced by the build. |
| Splash memory | 30 MB → ≈ 10 MB worst-case decode (§2.2) |
| Icons | Launcher foregrounds are 108 dp grids; no oversized bitmaps in `res/` (857 kB total) |
| Large images / video | Decoding is chunked in the studio/raster layer, thumbnails are cached natively (`ThumbnailCache`) and media never crosses the bridge as Base64 |
| Long work off the UI thread | Kotlin work runs in `Dispatchers.IO`-style coroutines; the web layer awaits, it does not spin |
| Startup | Boot placeholder paints immediately (inline SVG, no request); splash is 500 ms and auto-hides; theme/lang/dir are applied by a pre-Angular script so there is no flash or reflow |
| DB | Records are queried with projections and pagination; the audit found no unbounded `SELECT *` in a hot path |
| Unused dependencies | `@angular/forms` removed; no analytics/crash-reporting SDKs |
| Temp files | Trash retention and cache purge are exposed in Settings → Storage (behaviour pending device validation) |
| Low storage / OOM | Native paths surface typed errors (`StatusSaverErrors`) with localised copy instead of crashing; the export path checks free space before writing |

Not measured here (no device/browser): cold-start time, frame timings, PSS on large media,
APK/AAB size after R8.

---

## 8. Security and privacy

- **Permissions**: `INTERNET` (Capacitor's local WebView server), `POST_NOTIFICATIONS`
  (asked only when notifications are enabled), `USE_BIOMETRIC` (optional app lock),
  `WRITE_EXTERNAL_STORAGE` **capped at API 28**. No `MANAGE_EXTERNAL_STORAGE`, no
  `READ_MEDIA_*`, no contacts/SMS/call-log/location, no `QUERY_ALL_PACKAGES`. This is now
  asserted by a release gate, not just by review.
- **File access**: status folders are opened through the Storage Access Framework by explicit
  user choice; WhatsApp's private data directory is never touched, and there is no
  attempt to read WhatsApp's databases, messages or contacts. FileProvider exposes only
  `cache-path` and `files-path`; shares use temporary URI grants.
- **Data flow**: no backend, no accounts, no uploads, no telemetry, no third-party
  analytics. The only `fetch` calls read local object URLs. Verified by a gate that fails if
  a remote host appears in the client code or an analytics SDK appears in either manifest.
- **Storage**: SQLite lives in app-private storage; the crash log and the diagnostics ring
  buffer stay on the device; no media is written as Base64 into the DB or prefs.
- **Logs**: production Kotlin logging is warnings-only and avoids paths where the value is
  user data; the web layer logs nothing except three bootstrap/i18n diagnostics.
- **Signing**: no keystore, password or alias is committed. `.gitignore` covers
  `android/keystore.properties`, `*.jks`, `*.keystore`; a release gate fails the build if
  either a signing block with hardcoded passwords or a committed keystore appears.
- **Dependencies**: Capacitor 7.6.11, Angular 20.3, Ionic 8.8, ML Kit 16.0.1 (bundled OCR),
  Play Services Ads 23.3.0 + UMP 3.0.1 (compiled in, never initialised), AndroidX Biometric
  1.1.0. No advisories were checked online (no network access to advisory databases in this
  environment); the audit is limited to "no unexpected SDKs, no telemetry, no dead weight".

---

## 9. Testing

### 9.1 Automated — executed here, all green

| Gate | Command | Result |
| --- | --- | --- |
| Type check | `tsc -p tsconfig.app.json --noEmit` | clean |
| i18n + contract verification | `npm run verify` → `scripts/verify.mjs` | 1053 keys × 11 locales, **0 errors, 0 warnings** |
| Unit checks | `npm run verify` → `scripts/test.mjs` | 31 checks (engine + smart) **+ 15 new release gates**, all pass |
| Production build | `npm run build` | complete, 650.36 kB initial / 182.04 kB transfer, inside budget |
| Route smoke | `npm run smoke` | **34/34 routes** booted and rendered (includes the new `/settings/about`) |
| Capacitor sync | `npm run cap:sync` | web assets + config copied, plugins updated |

The 15 new release gates (`scripts/tests/release.test.ts`) assert, on every run: brand SVGs
and PNG dimensions; all five launcher densities and the 108 dp foreground grid; the
`<monochrome>` layer and forest background; the full splash qualifier matrix plus the
Android 12+ theme; the Capacitor splash config and its ≤ 1200 ms budget; every icon
referenced by `index.html` and the manifest existing on disk; the brand component being used
instead of the placeholder; release id/version/minify/signing and the R8 keep rules; no
committed key material; the four-permission surface with the legacy write cap; ads disabled
on both sides with a single guarded `MobileAds.initialize`; no analytics SDKs or remote
fetches; crash handling staying on-device; Urdu RTL plus a >900-key dictionary.

### 9.2 Emulator — not run

No emulator, no SDK. `docs/QA-CHECKLIST.md` records that and explains which checklist items
an emulator could cover later (5 partly, 7, 9, 10, 12–20) and which it never can (real
status media, OEM gallery providers, Sharesheet targets, hardware codecs, memory behaviour,
themed icons).

### 9.3 Physical device — not run, not claimed

The 20-item checklist is in `docs/QA-CHECKLIST.md`, every line marked **PENDING**. Nothing in
this report claims device validation.

---

## 10. Web production build

- Output: `dist/hd-status-saver/browser` (7.5 MB total, including all ten Noto Sans script
  subsets, the icons and the lazy chunks). Deploy that directory to any static host.
- SPA rewrite required (`/* → /index.html`), HTTPS required for PWA install and clipboard.
- No backend, no environment variables, no CORS, no ads. The demo engine drives the UI in a
  browser; Android-only capabilities (status scanning, MediaStore saving, notifications,
  biometric lock) are absent from the web build rather than faked, and the copy says so.
- Responsive navigation (bottom bar → rail → sidebar) is the Phase 1 system, unchanged;
  keyboard focus styles and reduced-motion handling are in the shared styles.
- PWA: manifest + icons + theme colours are in place; there is deliberately **no service
  worker**, so the app is installable as a shortcut but not offline-cached — adding a cache
  layer would create a stale-build risk that this phase was not asked to solve.
- Hosting instructions: `docs/RELEASE.md` §8.

---

## 11. Release artefacts

| Artefact | Path | Status |
| --- | --- | --- |
| Debug APK | `android/app/build/outputs/apk/debug/app-debug.apk` | **Not generated** (no toolchain) |
| Release APK | `android/app/build/outputs/apk/release/app-release.apk` | **Not generated** |
| Release AAB | `android/app/build/outputs/bundle/release/app-release.aab` | **Not generated** |
| Web bundle | `dist/hd-status-saver/browser` | Generated and verified here |

Release configuration that *is* in the tree: application ID `app.hdstatussaver`, versionName
`1.0.0`, versionCode `1`, R8 + resource shrinking with reviewed keep rules, debug variant
separated (`.debug`, `-debug`), signing read from an ignored `android/keystore.properties`
with `android/keystore.properties.example` documenting it, and the exact commands and
verification steps (`aapt2 dump badging`, `apksigner verify`, AAB content check) in
`docs/RELEASE.md` §3–4. Those commands were **not** executed here; the report does not claim
otherwise.

---

## 12. Monetization

Unchanged and inert. `ADS_ENABLED`, `ADS_ENABLED_ANDROID`, `ADS_ENABLED_WEB`,
`INTERSTITIAL_ADS_ENABLED`, `REWARDED_ADS_ENABLED`, `APP_OPEN_ADS_ENABLED` are all `false`
(`AD_CONFIG` in TypeScript, `AdsConfig` in Kotlin); all four banner unit IDs and the AdMob
app ID are empty; `isAdConfigurationActive()`/`AdsConfig.configured()` gate every SDK entry
point, so `MobileAds.initialize`, consent and `AdView` are unreachable. The manifest AdMob
`APPLICATION_ID` is the empty `${admobAppId}` placeholder, so the app builds and runs with no
AdMob account. A release gate asserts the flags, the empty IDs and the single guarded
initialise call. Only banners were ever implemented — no interstitial, rewarded, app-open or
native code path exists.

---

## 13. i18n and accessibility QA

- **Languages**: 11 (en, hi, mr, bn, te, ta, gu, kn, ml, pa, ur) with 1053 keys each, 0
  missing, 0 extra — enforced by `npm run verify` on every run.
- **Urdu RTL**: `dir="rtl"` is applied pre-boot and by the language service; a gate asserts
  the RTL flag. Logical CSS properties (`margin-inline`, `inset-inline`) are used throughout
  the shell, so mirroring comes from the writing mode rather than duplicated rules. The
  device pass on real Urdu text (Naskh shaping, longest labels) is PENDING.
- **Overflow**: buttons and chips use `u-truncate`/`u-clamp-2` and the layout is fluid from
  320 px; the device pass at large text scales is PENDING.
- **Numbers/dates**: formatted through `Intl` with the active locale; `Intl` coverage on
  older WebViews is the residual risk.
- **Touch targets**: interactive rows and buttons are ≥ 44 px (`min-block-size` on the shared
  row/button styles), matching the platform minimum.
- **Keyboard**: 7 `:focus-visible` rules cover nav items, buttons, chips and dialog actions;
  dialogs/sheets trap focus via Ionic's overlay container.
- **Screen readers**: 49 explicit `aria-label`s (19 in templates, 30 in inline templates),
  the brand mark is decorative (`aria-hidden`) everywhere it sits next to the name, and
  icon-only buttons carry labels. Charts/iconography never carries meaning alone.
- **Contrast** (computed, not eyeballed): body text 15.12:1, secondary 5.72:1, tertiary
  4.99:1 on white; dark-mode text 15.72:1, secondary 8.3:1 on night; brand pairs 5.55–16.92:1.
  All meet WCAG AA for their size role; sage is never used for text.
- **Reduced motion**: 7 `prefers-reduced-motion` blocks zero out transitions and Ionic's
  animations.

---

## 14. Scope control

No backend, no accounts, no cloud, no social features, no paid APIs, no subscriptions, no
new ad formats, no new product features. Every Phase 1–5 module is intact; the only
functional change is the About deep-link behaviour (which now actually lands on About). The
brand identity replaced a placeholder — it did not re-theme or re-layout the app.

---

## 15. Limitations, classified

| Classification | Items |
| --- | --- |
| **Implemented and tested** | Brand system (SVG sources + all raster exports, verified dimensions); launcher icon at 5 densities + round + monochrome; splash matrix incl. Android 12+ theme and night; web icons/favicon/manifest/metadata; brand mark in top bar, side nav, About, boot placeholder; palette + contrast; i18n completeness (1053 × 11); RTL flag; route graph (34 routes render); Bundle budgets; production web build; ads-off guarantees; release gates (15); crash handlers (code-level) |
| **Implemented, pending physical device** | Status scanning and saving through SAF; MediaStore gallery visibility; Sharesheet grants; photo/video studio export; ML Kit OCR; background removal on real photos; notifications and their permission; trash retention and restore; storage cleanup; settings persistence across restart; SQLite migration and file/DB consistency; app lock (biometric); splash and icon appearance on real launchers; R8-minified build behaviour; upgrade path |
| **Partially implemented** | Browser/route document titles (English only — needs translator input); PWA install works, offline caching intentionally absent; dependency-advisory review limited to "no unexpected SDKs" (no advisory database access here) |
| **Unsupported by design** | Backend/accounts/cloud sync; offline web caching; ads of any kind in this release; WhatsApp private data access (never attempted); iOS build (Android + web were the stated targets) |
| **Not implemented / not produced** | Debug APK, release APK, release AAB; emulator test run; instrumentation test run; physical-device validation; browser Lighthouse/visual pass |

---

## 16. What changed in this phase

- `brand/` — new: `build/` (4 generator modules), `logo/`, `android/`, `wordmark/`, `png/`,
  `splash/`, `_concepts/` (788 kB of SVG + PNG sources and exports).
- `src/app/shared/ui/brand-mark/brand-mark.ts` (+ use in top bar, side nav, settings About),
  `src/assets/brand/*.svg`, `src/index.html`, `src/styles/_base.scss`.
- `src/app/core/constants.ts` — version/phase, application id, `BRAND_COLORS`; placeholder
  monogram removed.
- `src/app/core/diagnostics/global-error-handler.ts` (new) + `app.config.ts` wiring.
- `src/app/features/settings/help.page.ts`, `app.routes.ts`, `preferences.page.ts` — About
  deep link, unused imports.
- Android: manifest, `build.gradle` (signing/R8/versions/debug separation),
  `proguard-rules.pro`, `values{,-v31,-night}`, adaptive icons, all launcher/splash bitmaps,
  `MainActivity.java` (crash log).
- `public/` icons, `manifest.webmanifest`, `capacitor.config.ts`.
- `scripts/tests/release.test.ts` (new, 15 gates), `scripts/test.mjs`, `scripts/smoke.mjs`.
- `package.json` (1.0.0, dead dependency removed), `.gitignore` (signing).
- Docs: `docs/BRAND.md`, `docs/RELEASE.md`, `docs/QA-CHECKLIST.md`, this report, README.

---

## 17. Approval

Phase 6 is complete at the level this environment allows. The next actions require a machine
with the Android toolchain and/or a device:

1. `npm install && npm run verify && npm run build && npm run cap:sync`
2. `cd android && ./gradlew assembleDebug assembleRelease bundleRelease` with
   `android/keystore.properties` in place
3. Verify the artefacts (`docs/RELEASE.md` §4), install the release APK
4. Walk `docs/QA-CHECKLIST.md` (20 items, all PENDING) and record evidence per line

Stopping here for review.
