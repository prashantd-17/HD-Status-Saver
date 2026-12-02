# Testing report — v1.1.0-preview.1

Separated honestly into **passed**, **failed (fixed)**, **not executed here** and
**device-required**. Nothing in the last two groups is claimed as working.

## Passed in this environment (2026-12-01)

| Command | Result |
|---|---|
| `npm ci` | 620 packages installed cleanly |
| `npm run verify` | ✅ dictionaries 1150 keys × 11 locales, 0 errors, 0 warnings; release gates 15, security gates 14, ui contracts 17 |
| `npm run test` | ✅ unit checks pass, including new `search.test.ts` (Smart Search scoring/filters/sorts, Indic/Arabic tokenisation, GIF89a loop/no-loop validity, TS↔Kotlin bridge parity, vault crypto contract, manifest intent surface) |
| `npm run build` | ✅ production bundle, initial total 666 kB (185 kB gzip), zero TS errors |
| `npm run smoke` | ✅ all routes render, including `/smart/search`, `/smart/vault`, `/smart/import`, `/studio/merge`, `/studio/gif`, `/studio/convert`, `/settings/storage` |
| `npm run cap:sync` | ✅ web assets copied, Android project updated |
| Dev-server route probe | ✅ HTTP 200 for `/`, `/smart/*`, `/studio/*`, `/settings/storage`, `/library`, `/create` (Angular dev server on `:8080`) |

Note: `npm run verify` already includes `npm run test` (`verify = verify.mjs && test.mjs`).

## Failed during development — and fixed

| Failure | Root cause | Fix |
|---|---|---|
| `VaultStore.kt: media must not be base64-encoded across the bridge` | PIN salt/hash were stored Base64-encoded in private prefs (not media, but the gate is absolute) | Salt/hash now hex-encoded; zero `Base64.encode` in native code |
| Security gate: `exactly one intent filter` | Manifest gained the two share filters | Gate rewritten: launcher + SEND + SEND_MULTIPLE (image/video) only, nothing else may appear |
| UI gate: `expected some tools to be honestly unavailable` | All 23 tools are now implemented | Gate rewritten: no `status:'soon'`, every catalogue id must resolve to a route, no `toolSoon` label on any page |
| Build TS2345 in search/vault/import pages | `i18n.t(string)` with dynamic keys | Signals typed `TranslationKey \| null` |
| Build NG2007/TS1206 in `video-studio.page.ts` | `type VideoMode` inserted between `@Component` and the class | Moved above the decorator |
| Build TS1361 `LOCKED_VAULT` | const imported via `import type` | Split into a value import |
| Test: Devanagari tokenisation split words | Regex `[\p{L}\p{N}]` excludes combining marks (`\p{M}`) | Real bug — search would have failed for Hindi/Marathi/Bengali/Tamil text; fixed and regression-tested |
| Test: GIF looped even with loop off | Encoder always wrote NETSCAPE2.0 (count 1) | NETSCAPE block now emitted only for loop-forever; Kotlin semantics documented to match |

## Not executed in this environment

- **Gradle / Android builds**: no JDK, Android SDK, `adb` or emulator exists in this
  sandbox (`java`/`gradle` absent). The Kotlin sources (vault, GIF, merge, share
  intents, cancellation) are therefore **compile-unverified locally**. The Android CI
  workflow runs on tag `v1.1.0-preview.1` and is the first real compile check — see
  the release page for its result before trusting any APK.
- **Gradle unit tests**: same toolchain limitation; not run.
- Anything requiring a device, a real WhatsApp `.Statuses` folder, hardware codecs,
  biometrics or OEM galleries.

## Device-required (all still open)

The full list is `docs/QA-CHECKLIST.md` (items 1–20 pre-existing, 21–30 added for this
release). Highlights for the new features:

- Share a photo/video from WhatsApp/Gallery to HD Status Saver (cold and warm start),
  save it, confirm it lands in Library + history.
- Create a vault, add media, lock, unlock with PIN and biometrics, restore, verify the
  original file is untouched and `files/vault` content is not readable as media.
- Merge 2–3 clips (portrait+landscape, one silent), create a GIF, convert a video;
  cancel a long merge mid-way; repeat on a low-storage device.
- OCR a Hindi poster in a Library photo, then find that photo in Smart Search by a
  word from the poster.
- Fresh install (SQLite v3 schema) and upgrade over `v1.0.0-preview.10` data.

## How to run everything (Windows, local)

```bat
npm ci
npm run verify
npm run test
npm run build
npm run smoke
npm run cap:sync
```

Android APK without a local SDK: push a `v*` tag and let GitHub Actions build both
APKs (see `docs/BUILD-APK.md`). With Android Studio installed, open `android/`,
let Gradle sync, and Run ▶ on a device — no other setup is needed.
