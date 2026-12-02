# HD Status Saver — brand identity

**Name** HD Status Saver · **Tagline** Save. Create. Share. · **Palette** forest, warm ivory, charcoal, sage

This document is the contract for the identity. Every value here is produced by
`brand/build/` and consumed by the app, the launcher icon, the splash screen and the web
build — nothing is hand-drawn twice, so the mark cannot drift between platforms.

---

## 1. The mark: why a ring, a bookmark and a spark

| Element | Meaning |
| --- | --- |
| Ring with an opening at the upper right | A status *ring* — the shape users already read as "story/status" — opened up, i.e. accessible rather than disposable |
| Bookmark inside the ring | Saving: the media is kept, not just watched |
| Sage four-point spark in the opening | Making something new with what you saved (Studio, Smart tools) |

The three elements are one gesture at every size: a status ring you can take something out
of. There is no download arrow, no WhatsApp logo, no photo-frame, no chat bubble, and no
gradient — all of which were considered and rejected during Phase 6 concept exploration
(`brand/_concepts/` keeps the alternatives and the reasoning).

Why this survives a launcher: the ring's stroke is **10 % of the canvas**, so at 24 px the
ring is still ~2.4 px of solid ivory; the bookmark is a filled block, not an outline; the
spark is a single closed polygon. Nothing in the mark is thinner than the ring.

## 2. Geometry (single source of truth)

All numbers are millimetres of a 1024 × 1024 canvas, defined once in
`brand/build/brand_config.py` and consumed by `geometry.py`, `svg_source.py` and
`build_assets.py`.

| Parameter | Value | Note |
| --- | --- | --- |
| Canvas | 1024 × 1024 | every export is a scale of this |
| Ring centre / radius | 512,512 / 318 | radius to the *middle* of the stroke |
| Ring stroke | 104 (10.2 %) | the legibility floor for a 24 px mark |
| Ring opening | 46° total, bisector at −45° | faces the upper right |
| Ring ends | cut by two **parallel** lines (`GAP_OFFSET = 318·sin 23° ≈ 124`) | parallel faces read as a deliberate opening; radial cuts look chopped |
| Bookmark | 168 × 244, centred at y = 516, corner radius 24, notch 84 deep × 104 wide | notch narrower than the ribbon leaves two clean legs |
| Spark | 8-point polygon, outer 72 / inner 25, at polar (−45°, r = 318) | sits centred in the ring opening |
| Tile | corner radius 232 (22.6 %) | matches Android's adaptive-icon mask closely enough to feel native |
| Mark scale on tile | 0.86 | leaves ~7 % breathing room inside the tile |

Because the ring is a filled band (outer arc + inner arc + two cut lines) rather than a
stroked path, the SVG and the raster export are geometrically identical — the earlier
stroked version produced visible artefacts at the cut ends.

## 3. Colour

| Token | Hex | Role | Contrast |
| --- | --- | --- | --- |
| Forest | `#183B35` | primary brand surface, icon tile, dark UI accents | ivory on forest **11.19:1** |
| Night | `#0E1512` | dark-mode surface, dark splash | ivory on night **16.92:1** |
| Ivory | `#F5F5F0` | mark on forest, light splash, paper | forest on ivory **11.19:1** |
| Moss | `#416B55` | secondary ink, on-light spark | moss on ivory **5.55:1** |
| Sage | `#A9C7AD` | the spark, on dark surfaces only | sage on forest **6.68:1**, on night **10.1:1** |
| Charcoal | `#141A17` | body text | charcoal on ivory **16.14:1** |

Rules:

- **Sage is an accent, never text.** It is a 3.8 %-of-canvas spark and a secondary ink.
- On a light surface the mark is Forest + Moss spark; on Forest/Night the mark is Ivory +
  Sage spark. There is no other colourway.
- No gradients, no shadows, no bevels, no glows. The identity is flat by design so it
  survives `shrinkResources`, themed icons and 1× phone screens.
- The **UI design system keeps its Phase 1 tokens** (`--c-primary`, `--c-bg`, …). The brand
  palette above is the source for artwork and native surfaces only; the app is not
  re-themed. The UI canvas token (`--paper-100`) is already `#F5F5F0`, so the brand ivory,
  the WebView background, the browser theme colour and the splash are now the same value —
  Phase 6 aligned them instead of introducing a second near-white.

## 4. Variants

| Variant | File | Use |
| --- | --- | --- |
| Full colour on tile | `brand/logo/hds-mark-on-forest-tile.svg`, `brand/png/hds-app-icon-{512,1024}.png` | launcher icon, PWA icon, store art, in-app brand block |
| Full colour, transparent | `brand/logo/hds-mark.svg` (ivory) | on forest/night surfaces, splash art |
| Light background | `brand/logo/hds-mark-on-light.svg` (forest + moss) | documents, invoice, print on paper |
| Dark background | `brand/logo/hds-mark-on-dark.svg` (ivory + sage) | dark UI, video end cards |
| Monochrome | `brand/logo/hds-mark-monochrome.svg` (single `#FFFFFF`) | Android 13 themed icons (`<monochrome>`), single-colour print, favicons |
| Lockup (mark + name + tagline) | `brand/wordmark/hds-wordmark-{forest,ivory}.svg` + `-1600.png` | README, store listing, press |

The app itself renders `hds-brand-mark` (`src/app/shared/ui/brand-mark/brand-mark.ts`), an
inline SVG component with three tones — `tile`, `ink`, `monochrome` — generated from the
same geometry. Inline SVG means no network request, no raster scaling and no flash of a
placeholder monogram.

## 5. Clear space, minimum sizes

- **Clear space**: half the tile width on every side (at 44 px → 22 px). Nothing may enter it.
- **Minimum sizes**: mark **24 px**; tile icon **32 px**; lockup **160 px** wide (below that
  use the mark alone — the tagline is not legible).
- **Never** redraw, rotate, re-colour, outline, add a drop shadow, place the ivory mark on a
  light surface, crop the ring, or set the name in another typeface.

## 6. Typography

System stack: `'Noto Sans', 'Segoe UI', system-ui, sans-serif`, weight 700 for the name,
500 with 7 % tracking for the tagline. Noto Sans is bundled (all 10 script subsets) so the
wordmark and the UI render the same on every device, including Devanagari, Bengali, Tamil,
Telugu, Gujarati, Kannada, Malayalam, Gurmukhi and Urdu (Naskh).

## 7. Asset inventory

```
brand/
├── build/          brand_config.py · geometry.py · svg_source.py · build_assets.py
├── logo/           hds-mark{,-monochrome,-on-light,-on-dark,-on-forest-tile}.svg, hds-app-icon.svg
├── android/        ic_launcher_background.svg, ic_launcher_foreground.svg (108 dp), ic_launcher_monochrome.svg
├── wordmark/       hds-wordmark-{forest,ivory}.svg + -1600.png
├── png/            app-icon 512·1024, maskable 512, round 512, mark ivory 512·1024, mark forest 512, monochrome 512
├── splash/         splash-light-1024.png, splash-dark-1024.png (design exports)
└── _concepts/      the rejected directions (a/b/c) kept for the design record
```

Generated into the app:

| Target | Path | Sizes |
| --- | --- | --- |
| Android legacy icons | `res/mipmap-{m,h,xh,xxh,xxxh}dpi/ic_launcher.png`, `…_round.png` | 48/72/96/144/192 |
| Android adaptive foreground | `res/mipmap-…/ic_launcher_foreground.png` | 108/162/216/324/432 (108 dp grid, mark inside the 66 dp safe zone) |
| Themed icon | `res/drawable/ic_launcher_monochrome.png` | 512 |
| Splash bitmaps | `res/drawable{,-port,-land}-…[-night]/splash.png`, `res/drawable/ic_splash_mark.png` | mark ≈ 26 % of the short side, max 1920 px |
| Web icons | `public/icons/app-icon-{192,512}.png`, `app-icon-maskable-512.png`, `app-icon.svg`, `public/apple-touch-icon.png`, `public/favicon.png`, `public/favicon.ico` | 32–512 |
| In-app copies | `src/assets/brand/*.svg` | vector |

## 8. Regenerating

```bash
python3 -m venv /tmp/venv && /tmp/venv/bin/pip install pillow   # once per machine
/tmp/venv/bin/python brand/build/build_assets.py                # from the repo root
```

The script prints `brand assets written` and rewrites every SVG and PNG listed above.
Change a number in `brand_config.py`, re-run, and the launcher icon, splash, favicon, PWA
icons and in-app mark all move together. `npm run verify` then checks that every generated
file still exists at the right dimensions (`scripts/tests/release.test.ts`, 15 gates).
