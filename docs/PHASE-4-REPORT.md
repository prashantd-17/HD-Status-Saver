# Phase 4 — Smart Tools & On-Device AI

**Branch:** `arena/7455f680-hd-status-saver` · **Base:** `36a95b7` (Phase 3, merged) ·
**Version:** `2.2.0-phase4` · **Status:** implementation complete, **not device-verified**.

This sandbox has no JDK, Android SDK, Gradle, `adb` or emulator, and no headless browser with a
real canvas. So: TypeScript, the Angular build, the verification script, the Node unit checks and
the happy-dom route smoke test were **actually executed**; Kotlin is **compiler-unverified** and no
camera, OCR, canvas or memory behaviour has been observed on hardware. Nothing below is claimed
otherwise.

Status buckets used throughout:

* **[T] implemented and tested here** — a command in this sandbox proved it.
* **[U] implemented, pending device testing** — compiles and is wired, but only a phone can prove it.
* **[P] partially implemented** — a real limitation is documented in the UI.
* **[UI]** UI only — explicitly *not* counted as done.
* **[X] not implemented** — disabled or absent, with the reason stated in the UI or here.

---

## 1. What was built

| Area | State | Delivered |
| --- | --- | --- |
| OCR (text from image) | [U] + [X] | Library / file / camera-picker input, explicit "Extract text", editable result, script badge, copy all / copy selection / share / save / `.txt` export; Latin + Devanagari via **bundled** ML Kit models; the eight other Indian scripts are listed as **unsupported** instead of guessed |
| Background remover | [P] + [U] | Color-similarity cut-out (border-flood estimate, tolerance / edge softness / shrink), transparent PNG export, solid-colour and replace-with-photo backgrounds, checkerboard preview, `{percent}% kept` readout plus warnings when the cut removes too much or the background is too busy. **No blur substitute, no pretence of ML segmentation** |
| Smart enhancement | [U] | Histogram-based auto settings (exposure, brightness, contrast, colour, sharpening, gentle denoise), six manual sliders, hold-to-compare preview, JPEG export at full size. Says in three places that it cannot restore missing detail or add resolution |
| Caption generator | [T] platform / [U] UI | 12 categories × 6 tones × 3 lengths, optional topic, deterministic per seed with re-roll, copy / copy all / share / save. Explicitly labelled **local templates, not generative AI** |
| Status description | [T] / [U] | Same engine with `short / medium / long` output — the brief's "describe what the status is about" |
| Hashtag generator | [T] platform / [U] UI | ~200 bundled tags across 12 categories in English, Hindi and Marathi, topic slug, dedupe, 12-tag sets, copy / save. States plainly that nothing here knows what is trending |
| Media information | [U] + [P] | Name, format, size, dimensions, aspect ratio, megapixels, pixel density, dominant colour, SHA-256 fingerprint, EXIF (camera, date, ISO, aperture, shutter, focal length), duplicate detection against the Library and perceptual similarity; oversized / large-file flags that never delete anything. Video frame rate and audio track are **not available** and are labelled "Not available" |
| Status assistant | [U] | Suggests one caption + tag set, then hands over to the existing Status Creator (`/studio/status?caption=…`, adopted as an editable text layer) or the photo editor. No editor was duplicated |
| Local model manager | [X] | **Not implemented, by design** — see §2. No downloadable model is used anywhere, so a download/verify/remove manager would be a UI with nothing behind it |
| Web companion | [T] | Every page renders in the browser; enhancement and matting run on canvas; OCR shows a real unsupported state; nothing uploads anywhere |
| Export & Library | [T]+[U] | Same `StudioExportService` path as Phase 3: encode → write → verify non-zero → register. No second media database |
| i18n | [T] | 170 new keys × 11 locales (813 total), Urdu RTL intact, no hardcoded strings, no English fallbacks |

Phase 1 design tokens, navigation and the `hds-` prefix are untouched; no screen was redesigned.

---

## 2. Model and tool evaluation (done before any code)

| Candidate | Licence | Size / APK cost | RAM | Android reach | Offline | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **ML Kit text recognition — bundled Latin** (`com.google.mlkit:text-recognition:16.0.1`) | Google ML Kit Terms, **closed source**, not Apache-2.0 | Bundled model, ≈4.5 MB total for both scripts | ~40–70 MB transient | API 23+, no Play Services needed when bundled | Yes | **Adopted** for Latin/English |
| **ML Kit text recognition — Devanagari** (`:text-recognition-devanagari:16.0.1`) | same | (in the ≈4.5 MB above) | same | same | Yes | **Adopted** for Hindi/Marathi |
| ML Kit TFLite subject segmentation / selfie segmentation | closed source, model often downloaded on first use | +several MB, first-run download | 80 MB+ | API 24+ | Partly | **Rejected** — first-run download and a memory profile we cannot verify here; a colour matte ships instead with honest limits |
| `@imgly/background-removal` / ONNX subject models (U²-Net, MODNet) | mixed (AGPL in places) | 4–180 MB model weights | 200 MB+ | WebGL/WASM; desktop-class | Yes | **Rejected** — licence risk, weight, and a desktop GPU expectation the brief forbids |
| Transformers.js / any local LLM for captions | Apache-2.0 code, model licences vary | 90 MB–1 GB | 300 MB+ | flagship-class | Yes | **Rejected** — the brief forbids presenting template text as AI, and a phone-sized LLM is out of scope for a 4-tool budget |
| Rule-based caption/hashtag engine (this repo) | own code, MIT-consistent with the project | 0 (data is a few kB) | ~0 | any | Yes | **Adopted** — and labelled as rules in the UI |

Consequences that shaped the build:

* **No `MANAGE_EXTERNAL_STORAGE`, no `READ_MEDIA_*`** were added; `verify.mjs` still rejects them.
  OCR reads a picked content URI, exactly like the Phase 3 importers.
* **The ML Kit licence is stated in three places**: `OcrEngine.kt` header, a comment beside the two
  Gradle lines, and user-facing copy (`smart.ocr.modelNote` in all 11 locales), because it is the one
  dependency that is not open source.
* **No model manager.** The brief made it optional ("if a local model is used"). Nothing is ever
  downloaded: OCR models arrive inside the APK, everything else is arithmetic on pixels. Adding a
  download manager for models that do not exist would be the "fake AI button" the brief forbids. This
  is the honest answer, not an omission.
* **CPU-only.** No GPU delegate, no NNAPI opt-in, no flagship requirement; every path is JS/canvas
  or ML Kit's CPU path.

---

## 3. Files

**New — engine (`src/app/core/smart/`, 1 863 lines total)**

| File | Lines | Role |
| --- | --- | --- |
| `smart-types.ts` | 253 | Tool catalogue (`SMART_TOOLS`), categories, languages, label-key maps, `CATEGORY_LABEL_KEY` / `TONE_LABEL_KEY` / `LENGTH_LABEL_KEY` |
| `perceptual.ts` | 122 | 64-bit dHash, Hamming distance, similarity, `areSimilar`, `sha256Hex` (WebCrypto), `sizeVerdict`, `bitsPerPixel` |
| `enhance.ts` | 283 | `analyseImage`, `autoSettings`, `hasEnhancement`, `applyEnhance`, `boxBlur`, `NEUTRAL_ENHANCE` |
| `matte.ts` | 215 | Border colour estimate, tolerance flood, feather, shrink, `compositeMatte` (transparent / colour / image) |
| `text-data.ts` | 113 | Caption line banks (English, Hindi, Marathi) |
| `caption-engine.ts` | 66 | Deterministic template composition with honest language fallback |
| `hashtag-data.ts` | 74 | ~200 bundled tags, 12 categories, English/Hindi/Marathi |
| `hashtag-engine.ts` | 66 | Set assembly, `topicSlug`, `joinTags` |
| `media-facts.ts` | 215 | JPEG APP1/TIFF EXIF reader, aspect snapping, megapixels, byte/duration formatting, dominant colour |
| `smart-media.service.ts` | 127 | Pixel loading (preview ≤2048 px and full size), canvas/blob helpers, `facts()` |
| `smart-ocr.service.ts` | 35 | `available` (native + Android), `recognize()`, supported/unsupported language lists |
| `smart-text-export.ts` | 107 | Share → download fallback, clipboard, saved-text store (`localStorage hds.smart.texts`, ≤40) |
| `tool-routes.ts` | 30 | Tool id → Smart route, with the Phase 3 studio routes as fallback |

**New — UI (`src/app/features/smart/`, 1 629 lines)**: `smart-home.page.ts` (69), `smart-source-picker.ts`
(88, shared `hds-smart-source` sheet), `smart-enhance.page.ts` (230), `smart-background.page.ts` (315),
`smart-captions.page.ts` (177, shared by captions and descriptions), `smart-hashtags.page.ts` (118),
`smart-info.page.ts` (224), `smart-ocr.page.ts` (230), `smart-assistant.page.ts` (178).

**New — native**: `OcrEngine.kt` (bundled Latin + Devanagari, script chosen by letter counts, 20 s
timeout, `PluginFailure(READ_FAILED)` on failure).

**New — styles/tests/docs**: `src/styles/_smart.scss` (457 lines, `.smart__*` + shared `.picker*`),
`scripts/tests/smart.test.ts` (17 checks), this report.

**Changed**: `app.routes.ts` (9 smart routes), `core/data/tools.data.ts` (6 tools `soon` → `ready`),
`core/native/status-saver.{types,plugin}.ts` (`OcrResultDto`, `recognizeText`), `StatusSaverPlugin.kt`
(38th method), `StatusSaverPluginShapeTest.kt`, `android/app/build.gradle` (2 ML Kit lines),
`core/studio/media-import.service.ts` (`captureImage()`, `capture="environment"`),
`features/tools/tools.*` (badge now only for `soon` tools, Smart Tools entry card, real routing),
`features/create/create-studio.page.ts` (route lookup through `toolRouteFor`),
`features/studio/scene-studio/scene-studio.page.ts` (adopts `?caption=` as a text layer),
`shared/icons.ts` (`copy`), `styles.scss` (imports `_smart`), `scripts/{verify,test,smoke}.mjs`,
`package.json` (2.2.0-phase4), `core/constants.ts` (`APP_PHASE = 'Phase 4'`), 11 translation files.

---

## 4. Architecture and reuse

* **One seam per concern.** Pure math in `core/smart/*.ts` (no Angular, unit-tested on Node), one
  service for pixels (`SmartMediaService`), one for OCR, one for text export. Pages inject; they do
  not compute.
* **No rewrite.** Import, export, toast, sheet, slider, segmented, icon-button, page-header and the
  Library/SQLite stack are the Phase 1–3 modules. `StudioExportService.export()` does the
  encode → write → verify → register sequence for every Phase 4 export, exactly as in Phase 3.
* **No duplicated editors.** The assistant navigates into the existing Status Creator and photo
  editor. The only change to Phase 3 code is `adoptCaptionFromRoute()` (23 lines) which reads
  `?caption=` and adds an editable text layer.
* **Design system.** `.smart__*` reuses the existing tokens (`--c-surface`, `--c-accent-soft`,
  `--sp-*`, `--r-*`, `--fs-*`) and the `.picker` grid the studio sheets use, so Phase 4 looks like
  Phase 3 without touching `_studio.scss`.
* **Tool routing.** `toolRouteFor(id)` = Smart route, else studio route, else `/tools/{id}`. That
  fixed a real Phase 3 defect: the Tools directory listed `ready` tools with a "soon" badge.

---

## 5. Tools, one by one

### 5.1 OCR — [U] with [X] coverage

Browser: `Capacitor.isNativePlatform()` is false → a real unsupported screen (`smart.ocr.unavailableTitle`)
explains that the recogniser exists only in the Android build, and no fake result is produced.
Android: bundled Latin + Devanagari models, both run offline, the higher letter-count wins, and
`mixed` is reported when both scripts appear. Supported: **English, Hindi, Marathi**. Listed as
unsupported: **Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi, Urdu** — those photos
open but the text is not read, which is what the copy says.

### 5.2 Background remover — [P]

The cut is colour similarity from a border estimate with tolerance, edge softness and shrink — **not**
a trained subject detector, and the note under the controls says so in every locale. Transparent PNG,
solid colour and replace-with-photo are real composites. Warnings fire when >85 % of the frame is
removed or the border is noisy. Hair, glass and motion edges stay imperfect and the copy says that
too. Export is capped at **3000 px** on the long edge so a 24 MP photo cannot exhaust a mid-range
phone's memory — the UI now states the cap instead of claiming "original size".

### 5.3 Smart enhancement — [U]

`analyseImage` measures luminance percentiles, contrast spread and saturation; `autoSettings` derives
exposure/brightness/contrast/colour/sharpen from those numbers; `applyEnhance` runs one pass with a
3×3 unsharp mask and an optional 3×3 box denoise. The preview is computed at 1440 px and debounced
90 ms; the export re-runs the same settings on the full-size pixels. Copy limits: pixels are adjusted,
no detail is invented, resolution is unchanged.

### 5.4 Captions, descriptions and hashtags — [T] logic, [U] UI

Deterministic, offline and instant: `generateCaptions` / `generateDescriptions` rotate through
per-language category banks and tone phrases and splice the optional topic; `generateHashtags`
assembles a 12-tag set with a topic slug and no duplicates. English, Hindi and Marathi have their own
banks — **every other locale falls back to English and says so** (`smart.languageFallback`) instead of
emitting English text labelled as Punjabi. The UI never says AI, model, smart generation or trending.

### 5.5 Media information — [U], [P] for video

JPEG EXIF is parsed in-house (IFD0 + Exif sub-IFD): camera, date, ISO, aperture, shutter, focal length.
PNG/WEBP report "no camera details". Dominant colour is a hue-bucket mode. SHA-256 is exact-duplicate
evidence; dHash + Hamming ≤ 10 is similarity. The scan is bounded to 10 library items so a large
library cannot stall the UI. **Honest gap:** frame rate and audio-track presence need
`MediaMetadataRetriever` in native code; they are `null` and rendered as "Not available" rather than
estimated.

### 5.6 Status assistant — [U]

One category + tone + optional topic → one caption plus a tag set → "Open status creator" passes the
line to the real creator as an editable layer; "Open photo editor" goes to the real editor. Nothing is
saved twice and no editor is re-implemented.

---

## 6. Android native changes — [U, compiler-unverified]

* `OcrEngine.kt`: reads the picked URI with `InputImage.fromFilePath`, runs both recognisers through
  `Tasks.await(…, 20 s)`, closes each client, picks the script by Devanagari/Latin letter counts,
  throws `PluginFailure(ErrorCode.READ_FAILED)` when the URI cannot be decoded.
* `StatusSaverPlugin.kt`: `ocr = OcrEngine(context)` in `load()`, `@PluginMethod fun recognizeText`
  running on the existing single-thread `io` executor and resolving `{text, script, languages}` — the
  bridge is now **38 methods**, mirrored in the TS interface and the instrumented shape test.
* `android/app/build.gradle`: two ML Kit dependencies, with the closed-source note in a comment.
* **No new permissions**, no manifest change, no second database.

Not verified here: Gradle dependency resolution, Kotlin compilation, ML Kit model packaging, APK size
delta (estimated ≈4.5 MB, unmeasured), and the real OCR accuracy on any script.

---

## 7. Web companion — [T]

All nine routes render in the browser and in happy-dom. Enhancement, matting, facts, hashing, captions
and hashtags are pure TypeScript and work identically. OCR reports a genuine unsupported state. Text
export uses Web Share when available and falls back to a Blob download; if neither exists the toast says
so. There is no backend, no upload and no "simulated success" path anywhere.

---

## 8. Storage, export and Library integration — [T]

* Every processed file goes through `StudioExportService`: encode → write to
  `Pictures|Movies/HD Status Saver/` (or IndexedDB `hds-studio` on web) → read back and verify non-zero
  → insert the `downloads` row. A failed write means no row, as in Phase 3.
* Categories reused: Edited Photos. Names follow `HDS-<prefix>-YYYYMMDD-HHMMSS.<ext>`.
* Originals are never modified — every tool loads a copy into canvas pixels.
* Saved text (OCR output, captions, tag sets) lives in `localStorage hds.smart.texts` (≤40 entries).
  `saveText()` now returns a boolean and the UI reports failure instead of pretending.
* **No second media database.** The SQLite schema is untouched (still v2).

---

## 9. i18n — [T]

* 170 new keys per locale, **813 keys × 11 locales**, verify reports 0 errors / 0 warnings.
* Urdu stays RTL (`dir="rtl"` from the existing service); the new pages use logical CSS properties
  (`inset-inline-*`, `margin-inline-*`) so nothing breaks in RTL.
* No hardcoded UI copy: the verification script's template scan passes for every new page, including
  `aria-label`/`title` attributes.
* Translation quality note: the non-English strings were written for this report pass, not reviewed by
  native speakers. Hindi and Marathi additionally carry caption/hashtag banks; the other eight locales
  fall back to English text **with a visible notice**.

---

## 10. Performance, memory and cancellation — design + [U]

* No model is loaded on app start. OCR clients are created per call and closed in a `finally`; only one
  recogniser runs at a time per request (two sequential OCRs, never two large models in parallel).
* Work happens off the main thread: native on the `io` executor, web inside `requestAnimationFrame`-free
  synchronous canvas passes sized to ≤2048 px (preview 1280–1440 px).
* Slider repaints are debounced (90–110 ms) and coalesced with a token so a fast drag cannot queue work.
* Memory guards: previews are downscaled, matte export is capped at 3000 px, `ngOnDestroy` drops the
  working bitmap and preview URL.
* No cancellation button: the honest reason is that each pass is a single synchronous JS/C++ chunk on
  web (nothing to interrupt mid-pass) and a 20 s-timeout task on native. Aborting a slider preview is
  already implicit — a new value supersedes the queued render.
* OOM: an exception is caught and surfaced as `error.exportFailed` / `error.importFailed`; the app does
  not crash-loop because nothing retains the failed bitmap. Untested on hardware.

---

## 11. Verification actually performed — [T]

| Gate | Command | Result |
| --- | --- | --- |
| TypeScript strict | `./node_modules/.bin/tsc -p tsconfig.app.json --noEmit` | 0 errors |
| Repo self-checks | `npm run verify` | 0 errors, 0 warnings · 813 keys × 11 locales · bridge 38/38 · no banned permissions · no base64 media |
| Unit checks | `npm run test` | **31 checks pass** (14 Phase 1–3 + 17 Phase 4) |
| Production build | `npm run build` | success · initial **625.78 kB raw / 175.13 kB transfer** (budget 900 kB / 1.6 MB) · one pre-existing NG8107 warning in `collage-maker.page.html` |
| Route smoke (happy-dom) | `npm run smoke` | **24/24 routes render** (15 existing + 9 new) |
| Capacitor sync | `npm run cap:sync` | web assets copied to the Android project |

**Not run here:** Gradle/Kotlin compilation, instrumented tests, any run on a device or emulator, any
canvas benchmark, any OCR accuracy measurement, any APK size measurement, licence scanning by tool
(the licence analysis in §2 is manual, from the dependency declarations).

---

## 12. Known limitations and honesty notes

1. **OCR is device-verified nowhere.** The Kotlin has never been compiled. Expect to fix small compile
   issues on the first device build (imports, ML Kit task types).
2. **Only three languages can be read.** Eight Indian scripts are explicitly unsupported. The UI says
   this in every locale; it is not a wording accident.
3. **Background removal is colour math.** No ML segmentation. Busy backgrounds will leave halos — the
   page warns before export and never blurs the leftovers.
4. **Enhancement adds nothing.** No super-resolution, no detail invention, no resolution change.
5. **Captions/hashtags are templates.** No model, no trending data, no claim of either. Eight locales
   get English output with a notice.
6. **Video analysis is partial.** Duration, resolution and size are real; frame rate and audio presence
   show "Not available" because no native probe was added in this phase.
7. **Model manager is not implemented** (see §2). Nothing downloads; nothing pretends to.
8. **Translations are unreviewed** by native speakers, as noted in §9.
9. **Prior-phase items found during the audit, and what happened:**
   * Tools directory showed a "soon" badge on every tool even when `ready` → **fixed** (badge is now
     conditional and `ready` tools navigate to their real screen).
   * `create-studio` resolved routes only through the studio map → **fixed** to use `toolRouteFor`.
   * Studio route titles are hardcoded English strings (`title: 'Photo editor · HD Status Saver'`).
     Phase 4 routes deliberately omit `title` rather than adding more untranslated copy; the
     inconsistency is left visible instead of silently rewriting eleven Phase 1–3 route titles.
   * `collage-maker.page.html` has an NG8107 optional-chain warning. Pre-existing, harmless, left alone
     rather than editing a working Phase 3 template for a cosmetic warning.
   * Nothing was found broken or removed; no Phase 1–3 feature regressed (§11 gates).

---

## 13. Pending physical-device test list (for Phase 6)

1. `./gradlew :app:assembleDebug` and `:app:testDebugUnitTest` / instrumented shape test — compile the
   Kotlin, confirm 38 methods, confirm ML Kit resolves offline.
2. Measure the APK size delta against the Phase 3 build; confirm the two bundled models are inside.
3. OCR: English poster, Hindi/Marathi printed page, handwritten note (expect partial), Bengali/Tamil
   photo (expect the unsupported message, never wrong text), 4000 px photo (memory + 20 s timeout).
4. OCR on a device with no Play Services / airplane mode.
5. Background remover: studio-style photo, busy market photo (expect warnings), hair edge case, 24 MP
   photo (3000 px cap + memory), replace-with-photo and solid-colour exports opened in the Library.
6. Enhancement: preview responsiveness during a slider drag on a mid-range device, before/after
   fidelity, exported JPEG vs preview, dark and overexposed frames.
7. Media info: JPEG with EXIF, screenshot without EXIF, HEIC (expect "no camera details"), video
   duration/resolution, duplicate scan over a 500-item library (10-item cap behaviour).
8. Captions/hashtags: all 11 locales for truncation and RTL Urdu layout; copy/share/save on Android.
9. Assistant: `?caption=` hand-off into the Status Creator, then export and confirm a new Library row.
10. Storage: fill the device, force a write failure, confirm no Library row is created and the toast is
    honest.
11. Memory: run OCR → matte → enhance back to back on a 3 GB device; confirm no OOM and no dropped
    frames in the UI thread.
12. Verify no new permission prompt appears anywhere in these flows.

---

## 14. Dependencies, licences, scope boundary and approval

**New dependencies:** `com.google.mlkit:text-recognition:16.0.1` and
`com.google.mlkit:text-recognition-devanagari:16.0.1` — Google ML Kit Terms, **closed source**, bundled
(no first-run download), free of charge, no account. Nothing else was added: no npm package, no model
weights, no API key, no backend, no telemetry.

**Scope boundary respected:** Phase 4 only. No cloud accounts, no backend, no social APIs, no AdMob, no
paid API, no Phase 5 work. `/tools/{id}` placeholder routes and every Phase 1–3 screen are intact.

**Approval:** Phase 4 is finished and reported. Physical-device validation is **not** claimed and is
tracked in §13. Work stops here pending approval before Phase 5.
