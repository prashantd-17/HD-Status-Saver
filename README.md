# HD Status Saver — Phase 1

**Save. Create. Share.**

A premium media companion for WhatsApp statuses, built as one Angular codebase that ships to
Android (Capacitor) and to the responsive web. Phase 1 delivers the product foundation: brand,
design system, navigation shell, eleven languages, and every screen in a reviewable, fully
interactive state.

> **Phase 1 scope.** This build is the interface foundation. Media discovery, saving, editing
> and AI tools are deliberately simulated — no file-system access, no uploads, no network
> media. See [What is real vs. simulated](#what-is-real-vs-simulated).

---

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Angular 20 (standalone components, signals, `OnPush`) | Typed, tree-shakeable, lazy routes by default |
| Shell / overlays | Ionic 8 standalone (`IonModal`) in Material mode | One platform-identical sheet/dialog/gesture implementation |
| Native shell | Capacitor 7 (config only in Phase 1) | Same web build ships to Play Store later |
| Styling | SCSS + CSS custom properties, single token layer | Light/dark, text scaling and per-script typography from one source |
| Icons | Lucide (one family, semantic names) | Consistent stroke weight; no mixed icon sets |
| Type | Noto Sans per script (latin, devanagari, bengali, telugu, tamil, gujarati, kannada, malayalam, gurmukhi, arabic) | Correct rendering for all 11 languages, on-device |

No UI kit, no icon pack beyond Lucide, no state library, no backend SDK.

## Getting started

```bash
npm install
npm start          # dev server → http://localhost:4200
npm run build      # production build → dist/hd-status-saver/browser
npm run verify     # i18n parity + hardcoded-string + hygiene checks
npm run verify:i18n
```

Android (once native work begins):

```bash
npm run build && npx cap add android && npm run cap:sync && npm run cap:android
```

## Project structure

```
src/
  app/
    core/                 framework-agnostic product layer
      constants.ts        brand, version, localStorage keys
      navigation.ts       the five primary destinations
      data/               mock media (16 items) and tool catalogue (23 tools)
      models/             MediaItem, Collection, Tool — typed, no `any`
      services/           stores and device services (see below)
      utils/              search matching
    i18n/                 languages, per-locale dictionaries, runtime translator
    shared/
      icons.ts            Lucide registry keyed by semantic name
      ui/                 reusable component set (button, sheet, tile, …)
    layout/               app shell, top bar, bottom nav, rail, sidebar
    features/             one folder per destination, lazy loaded
  styles/                 tokens, base, layout primitives
  assets/images/          photographic mock media
public/                   PWA manifest, app icons
scripts/verify.mjs        repository self-checks
```

### State & services

| Service | Responsibility |
| --- | --- |
| `MediaStore` | Mock library, saved/favourite/deleted state, collections (persisted) |
| `StatusStore` | Simulated status scanning with all seven UI states, tabs, search, selection |
| `LibraryViewStore` | Library browsing state (tab, sort, filters, view, selection) survives navigation |
| `SaveService` | Simulated save pipeline: per-item progress, success, “already saved”, failure |
| `TranslationService` | Runtime dictionary, `t()` with `{placeholders}` + English plurals, Intl date/number/byte/duration formatting |
| `ThemeService` | Light/dark/system + text scale, persisted, applied to `<html>` |
| `ViewportService` | mobile / tablet / desktop signal driving the navigation structure |
| `ToastService`, `StorageService`, `PreferencesService`, `PreviewService` | Feedback, guarded storage, download prefs, preview routing context |

State is signal-based and lives in root services so screens stay thin and navigation restores
exactly what the user left behind.

## Screens

| Route | Screen | Highlights |
| --- | --- | --- |
| `/home` | Home | Greeting, status hero with live counts + scan, quick utilities, recently saved strip, create panel, collections, privacy note |
| `/statuses` | Statuses | Search, All/Images/Videos tabs with counts, multi-select + bulk save, all UI states (ready, loading, empty, empty images, empty videos, permission, error) via “Preview UI states” |
| `/preview/:id` | Media preview | Immersive, no chrome; prev/next with truthful counter, save progress, share, favourite, details, collections, delete; simulated video playback; ← → / Esc |
| `/create` | Create Studio | Recent project, featured tools, Photo/Video/Create/Smart groups, tool destinations |
| `/library` | Library | All/Images/Videos/Favourites, search, sort, filters, grid/list, multi-select bulk actions, collections, recently deleted (restore), private vault |
| `/tools` | Tools | Searchable directory, section filters with counts, grouped results |
| `/tools/:id` | Tool detail | What the tool will do, honest “arrives next release” state |
| `/settings` | Settings | Theme, text size, language, download prefs, storage breakdown, privacy, support, about |
| `/settings/language` | Language | 11 languages in their own script and font, search, instant switch, persisted, RTL for Urdu |

## Internationalisation

- **11 locales** — English, Hindi, Marathi, Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam,
  Punjabi, Urdu. One flat, typed key namespace (397 keys) per language.
- **No hardcoded UI copy.** `npm run verify` fails the build on literal text, literal
  `placeholder`/`aria-label`/`title`/`alt` values, or unknown keys.
- **Parity enforced** — every locale must implement exactly the English key set with identical
  `{placeholders}`; duplicate and empty values fail verification.
- **Instant switching**, persisted to `localStorage`, `<html lang dir>` kept in sync.
- **Urdu RTL**: the document flips direction; directional icons mirror via `.u-mirror`; logical
  CSS properties (`inset-inline`, `margin-inline`, `border-start-*`) are used throughout.
- **Fonts per script** with Noto Sans, so no language renders in a fallback face.
- **Loading strategy**: English ships in the initial bundle; every other dictionary is a lazy
  chunk loaded *before* the switch, so a frame is never half-translated. The initial language is
  resolved and loaded before Angular boots (no English flash for a returning Hindi user).

## Design system

- Palette: forest `#183B35` primary, `#416B55` secondary, `#A9C7AD` accent, paper `#F5F5F0`,
  ink `#202823`, night `#0E1512`. Semantic tokens (`--c-…`) for primary, secondary, accent,
  backgrounds, surfaces, text, borders, success, warning, error, info, disabled — for both themes.
- Type scale, spacing (4px ramp), radii, elevation, motion tokens, and per-script font stacks.
- Reusable UI set: buttons, icon buttons, search field, segmented control, chips, media tile and
  grid, selection bar, bottom sheet, dialog, toast stack, skeletons, empty/permission/error
  state view, tool/settings rows, collection card, toggles, page headers, section headers.
- One icon family (Lucide) registered by semantic name — components never import SVG data.
- Light and dark themes share every component; the media viewer is intentionally always dark.

## Responsive & adaptive

| Width | Navigation | Notes |
| --- | --- | --- |
| < 768px | Sticky top bar + 5-item bottom nav | 48dp targets, safe-area insets, thumb-reachable actions |
| 768–1099px | Navigation rail + top bar | Labels stay visible in the rail |
| ≥ 1100px | Collapsible sidebar (persisted) + top bar | Content capped at `--content-max` |

Verified layouts at 360, 390, 430, tablet, 1366 and 1920 widths; grids use `auto-fill` so they
reflow rather than clip, segmented controls scroll instead of truncating, and long translations
wrap instead of overflowing.

## Accessibility

- Semantic landmarks, one `h1` per screen, skip-to-content link, `aria-current` on navigation.
- Every icon-only control has an accessible name; toasts are a polite live region; selection
  state is exposed with `aria-pressed` / `role="switch"` / `aria-selected`.
- 44–48px minimum targets (`--touch-min`), visible `:focus-visible` rings, keyboard support in the
  preview (← → / Esc) and through every sheet and dialog.
- Contrast: body/secondary text ≥ 4.5:1 in both themes; interactive control borders use a
  dedicated 3:1 token; status tones are paired with icons and text, never colour alone.
- `prefers-reduced-motion` disables shimmer, spins, slide-ins and modal transitions.

## Performance

- 155 kB gzipped initial payload; every destination and every non-English dictionary is lazy.
- `OnPush` everywhere, `@for` with `track`, computed signals instead of template method calls,
  Intl formatters cached per locale/options, images lazy-loaded with intrinsic dimensions.

## What is real vs. simulated

| Capability | Phase 1 |
| --- | --- |
| Navigation, theme, text size, language switching, persistence | **Real** |
| Saving (progress, success, partial, “already saved”, failure) | **Simulated** in `SaveService`; one mock item always fails so the error path is reviewable |
| Status scanning and its seven states | **Simulated** in `StatusStore` |
| Video playback in the preview | **Simulated** playback with a visible “Simulated playback” label |
| Favourites, collections, delete + restore, bulk actions | **Real** against the mock library, persisted locally |
| Share | Uses the Web Share API when available, otherwise explains that sharing arrives later |
| Download destination, vault, PIN, editing tools, AI tools | **Not implemented** — each screen states this plainly |

Nothing in the UI claims a file was written to the device or that a tool processed media.

## Verification

```bash
npm run verify      # dictionaries, templates, hygiene
npm run build       # AOT build, strict templates
```

`scripts/verify.mjs` checks dictionary parity and placeholders, rejects hardcoded UI copy and
literal accessibility attributes, validates every `i18n.t('…')` key, and fails on stray
`console.log` or leftover scaffold files.

## Known limitations (Phase 1)

- No native file access, so no real status discovery, save, share-to-gallery or vault.
- All media is bundled mock photography; there is no capture or import flow yet.
- Tool screens are destinations, not editors.
- Capacitor config and PWA assets are in place, but the Android project is not generated and no
  native plugins are wired.
- Dark/light, RTL and responsive behaviour are implemented from tokens; no automated visual
  regression suite runs in this environment.
- The final logo is not designed — a text wordmark (`HD`) is used as a placeholder.
