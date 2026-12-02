# Phase 3 — Creative Studio (photo, video, status, collage, quote/meme, image utilities)

**Branch:** `arena/6befddbd-hd-status-saver` · **Base:** `c101beb` (Phase 2, merged) ·
**Status:** implementation complete, **not device-verified**. The build sandbox has no JDK,
Android SDK, `adb`, emulator or headless browser, so Kotlin is compiler-unverified and no
canvas/WebCodecs run has been executed on real hardware. Every claim below is tagged with
what was actually executed.

Status buckets used throughout:

* **[T] implemented and tested** — executed here (TypeScript compiler, `ng build`, the
  verification script, Node unit checks, the happy-dom route smoke test).
* **[U] implemented, untested on a device** — code is complete and compiles, but only a
  real phone can prove it.
* **[UI]** UI only — explicitly *not* counted as done.
* **[X] not supported** — disabled in the UI with an explanation, never faked.

---

## 1. What was built

| Area | State | Delivered |
| --- | --- | --- |
| Photo editor | [U] | Library/file import (JPEG/PNG/WEBP, ≤400 MB, original untouched), crop with 6 aspect presets, rotate 90°, flip H/V, aspect-based crop, brightness/contrast/saturation/exposure/warmth/sharpness/blur, 8 filters, hold-to-compare, undo/redo, reset one + reset all, zoom/pan, JPEG/PNG/WEBP export with quality and custom dimensions, no-upscale clamp |
| Video studio (Android) | [U] | Device-side trim (draggable in/out handles), mute, compress at 3 presets, frame capture, real duration/resolution/size/format/audio info; lossless remux for trim/mute, `MediaCodec` transcode for compression, audio muxed back from the original |
| Video studio (web) | [T]+[X] | Info + frame capture are real; trim/compress/mute report `false` in `capabilities()` and the buttons are disabled with `studio.video.trimUnsupported` / `compressUnsupported` |
| Status creator | [U] | 1080×1920 default plus 4:5, 1:1, 16:9; solid/gradient/pattern/library backgrounds; multi-text with move, resize, rotate, size, weight, colour, background, alignment, line spacing, letter spacing, shadow, stroke; image, shape and sticker elements; layer order/duplicate/delete; undo/redo; 8 editable templates; 20 bundled stickers |
| Quote & meme creator | [U] | Same scene engine, `route.data.mode`; author attribution line, bundled sample quotes (no API), meme top/bottom text layouts |
| Collage maker | [U] | 2–9 images, 13 layouts, spacing, corner radius, background colour, per-frame replace and reposition (offset + zoom), aspect-adaptive layout, export to the Library |
| Image utilities | [U] | Resize, compress, convert in one page (`resize|compress|convert`); presets 320/640/1080/1440/1920, ratio lock, JPEG/PNG/WEBP with a `blob.type` guard, quality 40–100, live output size, explicit no-upscale warning |
| Export & Library | [T]+[U] | Every export writes a new file, verifies it is non-zero, then registers the row; categories: Edited Photos, Created Statuses, Collages, Quotes and Memes, Edited Videos; no row before a successful save |
| i18n | [T] | 170 new keys × 11 locales (643 total), Urdu RTL intact, zero English fallbacks |
| Architecture | [T] | One `StudioEngine` seam, five studio features, shared import/export/history/raster modules — no god-component, no business logic in templates |

Phase 1 design tokens, navigation, `hds-` prefix and the multilingual architecture are
unchanged; no screen was redesigned.

---

## 2. Files

### Created — shared studio core (`src/app/core/studio/`, 16 files)

```
studio-types.ts        bridge payloads (creation export, video edit, capabilities)
studio-engine.ts       StudioEngine interface, STUDIO_ENGINE token, provider factory
native-studio.engine.ts  Android adapter (chunked upload, device-side video)
web-studio.engine.ts     browser adapter (canvas + IndexedDB + localStorage)
media-import.service.ts  library → picked file → ImportedMedia (validation, probing)
studio-export.service.ts export pipeline, progress, adopt(), reportFailure()
raster.ts              canvas creation, image load/release, encode helpers
photo-edit.ts          PhotoEditState, adjustments, filters, aspects, crop maths
scene.model.ts         Scene, SceneElement, templates, stickers, palettes
scene-render.ts        renderScene/hitTest/wrapText/roundedPath
collage-layouts.ts     13 layouts, frameRect, coverCrop, limits
collage-render.ts      collage compositor
history.ts             generic undo/redo stack
quote-samples.ts       bundled quotes (no API)
blob-registry.ts       object-URL lifetime for web creations
tool-routes.ts         tool id → studio route (and `hasStudio`)
```

### Created — feature pages (`src/app/features/studio/`)

```
photo-editor/photo-editor.page.{ts,html,scss}
scene-studio/scene-studio.page.{ts,html,scss}      status | quote | meme via route data
collage-maker/collage-maker.page.{ts,html,scss}
image-tools/image-tools.page.{ts,html,scss}        resize | compress | convert
video-studio/video-studio.page.{ts,html,scss}
```

### Modified

```
src/app/app.config.ts                     STUDIO_ENGINE_PROVIDER registered (caught by smoke)
src/app/app.routes.ts                     9 studio routes (+ /studio/video)
src/app/core/models/creation.model.ts     CreationCategory, ExportRequest/Result, naming
src/app/core/models/media.model.ts        creationCategory, tool, origin 'creation'
src/app/core/data/tools.data.ts           11 tools flipped soon → ready
src/app/features/create/create-studio.*   tool → studio navigation, recent creations
src/app/core/studio/scene.model.ts        templating cleanup (no duplicated font tables)
src/app/shared/ui/slider/slider.ts        hds-slider (new component)
src/app/shared/icons.ts                   +19 icons
src/styles.scss, src/styles/_studio.scss  studio layout system
src/app/i18n/translations/*.ts            170 keys × 11
scripts/verify.mjs                        chunked-export exception + brand-key allowlist
scripts/smoke.mjs, scripts/smoke-harness.mjs  route smoke test (new)
package.json                              version 2.1.0-phase3, `npm run smoke`, happy-dom (dev)
```

### Created — Android

```
…/plugins/statussaver/CreationExport.kt   chunked base64 → temp file → verified MediaStore write
…/plugins/statussaver/VideoStudio.kt      trim/mute remux, MediaCodec transcode, frame grab
…/plugins/statussaver/db/*                v2 migration (nullable creation_category, tool)
…/StatusSaverPlugin.kt                    9 new @PluginMethods + helpers
…/androidTest/…/StatusSaverPluginShapeTest.kt  expected method set extended
```

---

## 3. Architecture: one seam, five features

`STUDIO_ENGINE` is the only platform branch in the studio code:

```ts
interface StudioEngine {
  capabilities(): StudioCapabilities;      // drives which buttons are enabled
  exportCreation(request, onProgress): Promise<StudioExportOutcome>;
  videoInfo(url): Promise<VideoInfo>;
  trimVideo / compressVideo / muteVideo / captureFrame(request): Promise<StudioExportOutcome>;
  hydrate(): Promise<void>;
  deleteCreation(id, deleteFile): Promise<void>;
}
```

* `NativeStudioEngine` — images are streamed in ≤96 KB base64 chunks to Kotlin, which writes
  them to a temp file and publishes through the same verified `DownloadEngine` the download
  flow uses. Video bytes never cross the bridge: Android edits in place and returns metadata.
* `WebStudioEngine` — canvas encode → IndexedDB blob (`hds-studio/blobs`) + metadata in
  `localStorage`. Video info and frame capture are real; re-encoding is not claimed.
* UI state (signals) never mixes with processing; each page owns a `History<T>` and calls the
  shared import/export services. No component exceeds ~700 lines and none contains codec code.

Export lifecycle for both platforms:
`encode → write (chunks) → verify size → insert DB row → done`, with progress capped at 99
until the row exists. The row is written **after** the bytes, so a failed export never leaves
a Library entry. `adopt()`/`reportFailure()` translate engine codes to localised toasts.

---

## 4. Photo editor [U]

* Import: Library sheet (existing creations/downloads) or system picker; validation rejects
  non-JPEG/PNG/WEBP and >400 MB with a code the UI translates.
* Crop boxes are stored in the **oriented** frame (rotate/flip first, crop second), which is
  what makes rotate → crop → rotate stay predictable.
* Non-destructive: `PhotoEditState { adjustments, filter, transform, aspect }` is applied once,
  at export; the original file is only ever read.
* Filters are `ctx.filter` chains (supported in Android WebView 8+ / Chromium); sharpness and
  blur are the two adjustments that need a filter kernel, and both fall back to a no-op when
  `ctx.filter` is unavailable rather than silently mis-rendering.
* Export: format chips (JPEG/PNG/WEBP), quality 40–100 for lossy formats, optional custom
  width/height with ratio lock, `clampToSource()` guarantees no upscaling and shows an
  explicit note when the requested size was reduced.

## 5. Video studio

Android [U] — `VideoStudio.kt`:

| Operation | Implementation |
| --- | --- |
| Trim / mute | `MediaExtractor` + `MediaMuxer` lossless copy of the selected range; audio copied unless mute was requested |
| Compress | `MediaCodec` decode → surface → H.264 encode at preset resolution/bitrate (original scale, ×0.75/0.5, bitrates 0.25–1.0×) → audio track muxed back from the original |
| Info | `MediaMetadataRetriever` + `OpenableColumns` (duration, resolution with rotation applied, size, MIME, audio present) |
| Frame | `MediaMetadataRetriever.getFrameAtTime(..., OPTION_CLOSEST_SYNC)` → JPEG, saved as an Edited Photo |

A preset the device cannot honour raises `UNSUPPORTED_FORMAT` and the toast explains it; audio
is only dropped when the user mutes.

Web [T]+[X] — `capabilities()` returns `videoTrim/videoCompress/videoMute = false`; the three
buttons render disabled with `studio.video.*Unsupported`. Frame capture and info work. Nothing
is faked, and no ffmpeg.wasm was added (licence/bundle/maintenance review alone would exceed
the phase, and a 25 MB wasm download contradicts offline-first).

## 6. Status, quote and meme creator [U]

One component (`scene-studio`) drives three tools from `route.data.mode`; the scene JSON is the
document, and export renders it at full resolution, so templates are editable — not flattened
screenshots. Elements: text (12 typographic controls), image (cover/contain, corner radius),
shape (circle/line/rect/ring/outline), sticker (20 bundled SVG glyphs). Layer list supports
reorder, duplicate and delete; drag/resize/rotate use pointer events with `hitTest`.

Templates: Birthday, Festival, Congratulations, Motivation, Love, Travel, Celebration,
Announcements — each a `buildTemplate()` result with localised sample copy and swatches drawn
from the Phase 1 palette. All artwork is app-drawn; no scraped assets.

## 7. Collage maker [U]

13 layouts for 2–9 images, spacing/radius/background controls, per-frame replace and
reposition (pan + zoom), preview rendered by `renderCollage()`, exported as a creation with
category `collage`. Layouts are expressed as normalised rectangles, so they adapt to 1:1, 4:5,
9:16 and 16:9 output.

## 8. Image utilities [U]

`/studio/resize`, `/studio/compress`, `/studio/convert` all render `ImageToolsPage` in a
different mode: presets, ratio lock, format chips (JPEG/PNG/WEBP) guarded by `blob.type`,
quality 40–100, live "Output W × H" and `{size}` read-out, no-upscale clamp. The page reads
`route.snapshot.data['mode']` in the constructor and renders after `viewChild` exists — order
matters, keep it.

---

## 9. Android native changes [U — no compiler available]

* **`CreationExport.kt`** — session registry (≤4 concurrent, ≤64 MB per export), 96 KB chunk
  decode → temp file, size re-read before publishing, `DownloadEngine.save()` reuse (unique
  name, free-space check, `IS_PENDING` handling, post-write verification), then the record is
  rewritten with `creationCategory` + `tool`. `abort()` deletes the temp file; stale temp
  files are swept on plugin load.
* **`VideoStudio.kt`** — see §5. All work happens on the existing `hds-status-io` executor.
* **`StatusSaverPlugin.kt`** — 9 new methods (`beginCreationExport`, `appendCreationExport`,
  `finishCreationExport`, `abortCreationExport`, `getVideoInfo`, `trimVideo`, `compressVideo`,
  `muteVideo`, `captureVideoFrame`); `DownloadRecord.toJsObject()` now emits
  `creationCategory`/`tool`. Exports go through `runWithLegacyStoragePermission` so Android 9
  and below still get the single legacy write permission the Phase 2 download flow uses.
* **DB v2** — see §11.
* No new Android permission was added. No `MANAGE_EXTERNAL_STORAGE`. No path/URI logging.

> **Unverified:** Kotlin could not be compiled here (no JDK/Android SDK). Expect the first
> `./gradlew assembleDebug` to surface small API-usage fixes in `VideoStudio.kt` (the
> `MediaCodec` drain loop is the most likely spot); treat those as compile fixes, not design.

## 10. Web compatibility

| Capability | Web |
| --- | --- |
| Photo edit + export | yes (canvas, `toBlob`), persisted in IndexedDB |
| Status / quote / meme / collage | yes |
| Resize / compress / convert | yes |
| Video info, frame capture | yes (`<video>` metadata, `drawImage`) |
| Video trim / compress / mute | **no** — disabled with an explanation |
| Downloads folder | not applicable; creations live in IndexedDB and are downloadable |

Browser API detection is explicit: `HTMLCanvasElement.prototype.convertToBlob` is feature
tested and falls back to `toBlob`; a missing `ctx.filter` degrades to identity instead of
throwing. No uploads, no network calls, no telemetry.

## 11. Database changes

`hd_status_saver.db` v1 → **v2**, append-only migration list:

```sql
ALTER TABLE downloads ADD COLUMN creation_category TEXT;
ALTER TABLE downloads ADD COLUMN tool TEXT;
CREATE INDEX idx_downloads_creation ON downloads(creation_category);
```

Both columns are nullable, so every Phase 2 row and query keeps working and downloads simply
carry `NULL`. Media bytes are never stored in SQLite — only paths/metadata. Cursor reads for
these columns are defensive (`getColumnIndex` + `isNull`), so an old cursor cannot crash.

## 12. i18n

* 170 new keys in `en.ts`, merged into all 10 other locales (`hi mr bn te ta gu kn ml pa ur`),
  using the existing single-quoted literal style and the same `{placeholder}` sets.
* 643 keys × 11 locales; `npm run verify` reports **0 errors, 0 warnings**.
* `quote.author.one` is the app's own name, so it stays in Latin script in every locale; the
  verifier allows that one brand key explicitly rather than hiding a real miss.
* Urdu remains RTL through the existing `dir` handling; no directional strings were hardcoded.

---

## 13. Verification actually performed [T]

| Command | Result |
| --- | --- |
| `npx tsc -p tsconfig.app.json --noEmit` | clean (no `any`, no unused) |
| `npm run verify` | 643 keys × 11 locales, bridge parity 36/36, manifest clean, **0 errors, 0 warnings** |
| `npm run test` | 14 unit checks pass |
| `npx ng build` | success — initial 607.08 kB raw / 169.81 kB transfer (budget 900 kB / 1.6 MB); component styles inside the 9 kB / 16 kB budgets |
| `npx cap sync android` | assets + plugin config copied |
| `npm run smoke` | **15 routes render**: `/`, `/statuses`, `/create`, `/library`, `/tools`, `/settings`, `/studio/photo`, `/studio/status`, `/studio/quote`, `/studio/meme`, `/studio/collage`, `/studio/resize`, `/studio/compress`, `/studio/convert`, `/studio/video` |

The smoke test earned its keep: it caught a real defect — `MediaStore` injected the
`STUDIO_ENGINE` token but `app.config.ts` never provided it, so every screen that touched the
studio crashed at runtime while `tsc` and `ng build` stayed green. Fixed by registering
`STUDIO_ENGINE_PROVIDER`.

**Not performed (no hardware):** Gradle/Kotlin compile, JVM + instrumented tests, any
on-device render, any real canvas/codec/MediaStore run, screenshots. The brief asks for
screenshots of completed tools; this sandbox cannot produce a truthful one, so they are
replaced by the route-level render evidence above. Do not treat a green build as proof of a
working editor.

## 14. Known limitations

1. **Kotlin is compiler-unverified.** Expect small fixes on the first real Gradle build.
2. **Web cannot trim/compress video** and says so in the UI (no ffmpeg.wasm — licence, ~25 MB
   wasm download, and it would break the offline-first promise).
3. **`ctx.filter`** is required for filters/blur/sharpness; on an ancient WebView the editor
   still runs but those stages are identity — matching the "disable, don't fake" rule.
4. **Merge/join is not implemented** (needs a multi-track timeline, out of scope). The tool
   stays `soon` and is no longer routed anywhere.
5. **Estimated video size** is not shown: a reliable estimate is not available before encoding,
   and the brief forbids guesses.
6. **Export cancellation** aborts the chunk stream and deletes the temp file; a partially
   written MediaStore entry is removed, but Android cannot always roll back an interrupted
   `MediaMuxer` run — the file is left incomplete and *unregistered*, so the Library never
   shows it.
7. **Large imports** are bounded by §3's streaming design, but peak memory during a 400 MB
   decode is still browser/WebView dependent (unmeasurable here).
8. **Right-to-left canvas text** relies on WebView shaping; Urdu sample copy is verified in the
   dictionaries, not rendered on a device here.

## 15. Manual device test plan (16 workflows)

Run in order on a real phone (`./gradlew assembleDebug` first). For each: open the Library
afterwards and confirm exactly one new entry, then share and delete it.

1. **Crop a photo** — Create → Photo editor → choose a photo → Crop → pick 1:1 → drag a corner →
   Apply. Preview shows the crop; the original timestamp is unchanged.
2. **Filters** — Filters → Vivid → hold Compare: the original flashes back, nothing is written.
3. **Undo/redo** — make 5 edits, undo 3, redo 2, then Reset all. Controls return to neutral.
4. **Export a photo** — Export → JPEG 92% → Export. Progress reaches 100%, Library shows the
   file under *Edited photos* with the expected dimensions.
5. **Verify in Library** — open the entry: preview, share, delete all work; deleting leaves the
   original intact.
6. **Trim a video** — Video studio → pick a 30 s clip → drag the end handle to ~10 s → Trim.
   New file ≈ 10 s, audio present, source untouched.
7. **Compressed export** — same clip → preset *Balanced* → Compress. Output is smaller, duration
   preserved; if the device refuses, the toast names the reason (no silent failure).
8. **Audio preserved** — play the trimmed and compressed outputs; sound must be there.
9. **9:16 status with text** — Status creator → type a line, move/rotate it, pick a gradient →
   export. Library: *Created statuses*, 1080×1920.
10. **Export + share a status** — share from the preview; the Sharesheet receives the right
    content URI (no permission prompt on Android 10+).
11. **Collage** — 4 photos, 2×2 layout, 12 dp spacing, radius 16 → export. Library: *Collages*.
12. **Quote card** — quote mode, sample quote, change alignment and colour → export.
13. **Meme** — meme mode, top/bottom text → export.
14. **Resize + compress** — 4000 px photo → 1080 preset → Export, then Compress at 60%.
15. **Offline** — enable airplane mode, repeat 4, 9 and 11. Everything must still work.
16. **Originals unchanged** — before/after checksums of the imported originals (e.g. via Files)
    must be identical.

Also: kill the app mid-export (backgrounding) and confirm no Library row and no pending
MediaStore entry; export the same image twice and confirm two timestamped files.

---

## 16. Dependencies and licences

* **No new runtime dependency.** No ffmpeg, no image library, no paid API, no account, no
  backend, no cloud processing, no telemetry, no analytics, no ads.
* Android work uses platform APIs only: `MediaCodec`, `MediaExtractor`, `MediaMuxer`,
  `MediaMetadataRetriever`, `MediaStore`, `SQLiteOpenHelper`.
* Browser work uses canvas, `Blob`, IndexedDB and `<video>` — all platform.
* **Dev-only:** `happy-dom` (MIT) for the route smoke test; it never ships in the bundle.

## 17. Scope boundary

Phase 3 only. No AI features, no cloud, no accounts, no backend, no social feed, no ads, no
paid integration, no Phase 4 work. Phase 1/2 screens, services and flows are untouched except
where this phase had to extend them (`app.config.ts`, `app.routes.ts`, `tools.data.ts`,
`create-studio.*`, `media.model.ts`, `verify.mjs`).

## 18. Approval

Phase 3 is implemented and reported. Two things are honestly outstanding — the Kotlin/Gradle
build and all real-device testing, neither possible in this sandbox. **Waiting for approval**
before any Phase 4 work.
