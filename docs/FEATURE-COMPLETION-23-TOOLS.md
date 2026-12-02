# Feature completion report — all 23 catalogue tools

Branch `arena/dff7fbd7-hd-status-saver`, tag `v1.1.0-preview.1`.

Every tool in `src/app/core/data/tools.data.ts` is `status: 'ready'` and resolves through
`core/studio/tool-routes.ts` / `core/smart/tool-routes.ts` to a real screen. There is no
"Coming Soon" label anywhere in the UI; a permanent gate in `scripts/tests/ui.test.ts`
fails the build if a `status: 'soon'` or a `toolSoon` label ever returns.

Legend: **Web** = works in the browser build · **Android** = works via the first-party
Kotlin plugin · **QA** = still needs the device pass listed in `docs/QA-CHECKLIST.md`.

| # | Tool | Route | Web | Android | How it really works / honest limits |
|---|------|-------|-----|---------|-------------------------------------|
| 1 | Crop / resize / rotate / flip | `/studio/photo` | ✓ | ✓ (creation export) | Canvas editor with crop geometry, rotate/flip, resize; export saves to Library. |
| 2 | Filters | `/studio/photo` | ✓ | ✓ | Canvas filter pipeline, real pixel output. |
| 3 | Enhance | `/smart/enhance` (+ editor tab) | ✓ | ✓ | Measured auto-enhance (histogram-driven), never a fake "AI" label. |
| 4 | Background removal | `/smart/background` | ✓ | ✓ | Classical matting (border-colour estimation + refinement). Labelled as such — not presented as ML segmentation. |
| 5 | Image compression | `/studio/compress` | ✓ | ✓ | Real re-encode with size/quality trade-off and before/after bytes. |
| 6 | Video trim | `/studio/video` | metadata only | ✓ | Native MediaExtractor/MediaMuxer lossless remux trim; browser honestly reports metadata only. |
| 7 | Video merge | `/studio/merge` | ✗ (explained) | ✓ | 2–10 clips, reorder/remove, preview list. Native: each clip normalised (scale/rotate/encode), then sample-concatenated. If audio formats disagree or a clip has no audio, output is silent and the UI says so (`audioKept=false`). Cooperative cancellation. |
| 8 | Video compression | `/studio/video` | metadata only | ✓ | MediaCodec transcode with presets, progress, cancellation, low-storage guard. |
| 9 | GIF maker | `/studio/gif` | ✓ | ✓ | Real animated GIF89a. Web: video-element frames → canvas → first-party TS encoder. Android: `GifEncoder.kt` (median-cut ≤256 colours, LZW, NETSCAPE2.0). Bounds: 90 frames, ≤24 fps, ≤960 px, pixel budget. Loop toggle honoured (no NETSCAPE block when off). |
| 10 | Video converter | `/studio/convert` | ✗ (explained) | ✓ | Transcodes to MP4 (H.264) at the chosen preset. Other containers are not offered: the device cannot write them reliably, and the UI says why. |
| 11 | Collage | `/studio/collage` | ✓ | ✓ | Canvas collage with per-cell zoom, real export. |
| 12 | Status maker | `/studio/status` | ✓ | ✓ | 9:16 canvas composition, export to Library. |
| 13 | Quote creator | `/studio/quote` | ✓ | ✓ | Canvas quote cards, built-in styles. |
| 14 | Meme creator | `/studio/meme` | ✓ | ✓ | Canvas meme editor with top/bottom text. |
| 15 | OCR | `/smart/ocr` | unsupported (explained) | ✓ | ML Kit bundled Latin + Devanagari models, offline. Other scripts are listed as unsupported. Recognised text for Library items is stored on-device (`OcrTextStore`) so Smart Search can find photos by words inside them. |
| 16 | Captions | `/smart/captions` | ✓ | ✓ | Built-in template engine (labelled as templates, not AI). |
| 17 | Hashtags | `/smart/hashtags` | ✓ | ✓ | Built-in topic template banks (labelled as templates). |
| 18 | Image description | `/smart/description` | ✓ | ✓ | Honest fact sheet from real metadata (EXIF, dimensions, colour stats). Never claims scene understanding. |
| 19 | Smart Search | `/smart/search` | ✓ | ✓ | Deterministic, explainable: searches filenames, type, date, size, tags, collections, favourites, recent saves and stored OCR text over the real Library + currently scanned statuses. Field weights + matched-field labels; kind/source/collection/favourite/recency filters; 4 sorts; optional on-device search history. No semantic/AI claims. |
| 20 | Downloader / Import | `/smart/import` | session-only (explained) | ✓ | Lawful intake only: (a) Android share sheet `ACTION_SEND`/`SEND_MULTIPLE` image/video, cold + warm launch; (b) system file picker. Everything saves through the existing verified save pipeline (hash-verified, deduped). A link field validates the URL and explains that nothing is fetched — no scraper, no DRM/auth bypass, no fake "universal downloader". |
| 21 | Private Vault | `/smart/vault` | Android-only (explained) | ✓ | AES-256-GCM per file, key in Android Keystore (`hds_vault_key`), PBKDF2-HmacSHA256 (210k) PIN verifier — the PIN itself is never stored. Biometric unlock is a second factor at the same gate (the Keystore key itself is not biometric-bound, so the PIN always remains available and no bypass exists around either check). Encrypted JSON index; a copy enters the index only after encrypt+verify succeed; the original Library file is never touched by "add". Previews decrypt to app cache only; auto-lock on background/destroy; forgot-PIN = reset destroys the encrypted files (no backdoor, UI says so). Never exposed via MediaStore/thumbs/notifications/logs/backups (backup rules exclude all domains). |
| 22 | Duplicate manager | `/smart/info` | ✓ | ✓ | Exact + perceptual (dHash) duplicate detection over real files. |
| 23 | Storage manager | `/settings/storage` | ✓ | ✓ | Real per-category usage from the plugin/demo engine, temp cleanup, trash purge. |

## Cross-cutting completion in this pass

- **Share-sheet integration**: `AndroidManifest.xml` declares `SEND`/`SEND_MULTIPLE`
  (image/*, video/*) filters; the plugin captures intents on cold start and via
  `handleOnNewIntent`, validates every URI with `MediaUriGuard`, and surfaces items to
  `/smart/import`. The security gate now permits exactly these three intent filters.
- **Cancellation**: long native video jobs (render/merge/GIF/transcode) check a volatile
  cancel flag; bridge method `cancelMediaJobs` + studio Cancel UI.
- **Database**: `StatusSaverDb.onCreate` now runs migrations 1..3 (fresh installs
  previously missed v2/v3 tables). Needs the upgrade/fresh-install device checks.
- **Settings**: feedback and "rate" are real — both go through the system share sheet
  (`toast.feedbackShared`); empty feedback is rejected with `toast.feedbackEmpty`.
  The catalogue/storage card points to the real `/settings/storage` screen.
- **Library**: the old vault explainer sheet was removed; the shortcut opens the vault.
- **i18n**: 1150 keys × 11 locales with real translations (no English copying);
  `scripts/verify.mjs` enforces exact parity and rejects hard-coded UI strings.
- **Tests**: new `scripts/tests/search.test.ts` (search scoring/filters/sorts, Indic +
  Arabic tokenisation, GIF89a validity + loop behaviour, TS↔Kotlin bridge parity,
  vault crypto contract, manifest surface). The suite caught and fixed two real bugs
  (Indic tokeniser splitting on combining marks; non-looping GIFs still looping).
