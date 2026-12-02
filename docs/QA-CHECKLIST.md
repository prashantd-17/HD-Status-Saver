# Real-device QA checklist — HD Status Saver 1.1.0

Every item below is **PENDING**. None of it has been executed: this build environment has
no JDK, Android SDK, `adb` or emulator, so no Android artefact could be produced or run
(see `docs/PHASE-6-REPORT.md` §9). The list exists so the first person with a device can
work through it in order and record evidence against each line.

Record per item: device + Android version, build (`app.hdstatussaver`, versionName `1.0.0`,
versionCode `1`), pass/fail, screenshot or logcat excerpt.

| # | Area | Steps | Expected | Status |
| --- | --- | --- | --- | --- |
| 1 | Folder selection | Statuses → "Choose status folder" → grant `WhatsApp/Media/.Statuses` via the system picker; deny once, then grant | Denial is explained without a crash; the grant survives app restart; no WhatsApp-private path is ever requested | ☐ PENDING |
| 2 | Status detection | With the grant in place, open Statuses | Images and videos listed with thumbnails, correct counts, no duplicates on refresh, empty state when the folder is empty | ☐ PENDING |
| 3 | Image download | Long-press/save an image status | Appears in Library within a second; success toast; no permission dialog on Android 10+ | ☐ PENDING |
| 4 | Video download | Save a video status | Copy completes, progress shown, file size matches the source | ☐ PENDING |
| 5 | Gallery visibility | Open the system Gallery/Photos | Saved files visible in the expected app album (MediaStore insert), with correct mime type and filename | ☐ PENDING |
| 6 | Sharesheet | Share a saved item to 2–3 targets (Messages, Drive, Photos) | System sharesheet opens with a preview; the target can read the file; the grant expires afterwards | ☐ PENDING |
| 7 | Photo editing | Studio → Photo editor: adjust, crop, filter, text → Export | Export succeeds, undo/redo works, result opens in Library and shares | ☐ PENDING |
| 8 | Video trim / compress | Studio → Video studio: trim, choose a quality, export | Playable output, correct duration, progress and cancel behaviour, low-storage warning | ☐ PENDING |
| 9 | Background removal | Smart tools → Remove background on a portrait and on a complex image | Mask is plausible, no OOM on a 12 MP photo, cancel returns cleanly | ☐ PENDING |
| 10 | OCR | Smart tools → Text from image (English + Devanagari) | Recognised text matches the image, copy works, first run needs no model download (bundled ML Kit) | ☐ PENDING |
| 11 | Notifications | Settings → Notifications: enable, deny permission once, save a file | Permission asked only when enabled; notification appears on save; disabling stops it | ☐ PENDING |
| 12 | Storage cleanup | Settings → Storage: clear temporary files, purge trash | Sizes drop, library intact, no orphaned files in `Android/data` after cleanup | ☐ PENDING |
| 13 | Trash recovery | Delete an item → Trash → Restore | Item returns to Library with DB row and file consistent; permanent delete removes both | ☐ PENDING |
| 14 | Offline | Airplane mode → browse, save, edit, export, restart | Everything above works; no network errors, no spinner waiting on a host | ☐ PENDING |
| 15 | 11 languages | Switch through all 11 languages | No missing keys, no raw key names, no clipped buttons; layout reflows | ☐ PENDING |
| 16 | Urdu RTL | Switch to Urdu | Mirrored navigation, icons with directional meaning flipped, dialogs/buttons aligned right, no overflow | ☐ PENDING |
| 17 | Icon and splash | Cold start in light and dark mode; check launcher (normal, round, themed) | Brand tile icon at every mask, brief branded splash, no white flash, correct ivory/night surface | ☐ PENDING |
| 18 | Ads disabled | Watch the app for a session with logcat open (`adb logcat \| grep -i admob`) | No ad views, no `MobileAds.initialize`, no consent dialog, no network calls to ad hosts | ☐ PENDING |
| 19 | APK install | Install the signed release APK on a clean device | Installs without unknown-source warnings, launches, first-run onboarding appears | ☐ PENDING |
| 21 | Share intent (single) | From Gallery/Files share one photo to HD Status Saver, app fully closed; repeat with the app already open | App opens on Import, the photo is listed, saving puts it in Library + Download History with a verified file; temporary URI permission is not held afterwards | ☐ PENDING |
| 22 | Share intent (multiple + video) | Share 3 items incl. one video from WhatsApp to HD Status Saver | All items listed with correct types; save reports saved/duplicates honestly; a non-media share (text/link) is explained, not saved as a file | ☐ PENDING |
| 23 | Vault lifecycle | Create PIN (mismatch once, then match), add 1 photo + 1 video from Library, lock, unlock with wrong PIN once then correct | Original Library files untouched; wrong PIN rejected; items preview only while unlocked; backgrounding the app re-locks | ☐ PENDING |
| 24 | Vault biometrics + reset | Enable biometrics, unlock by fingerprint/face; then use Reset with a forgotten PIN | Biometric unlock requires enrolled biometrics and succeeds at the same gate as the PIN; with biometrics unavailable the PIN still unlocks; reset deletes PIN + encrypted files and the originals in Library still open | ☐ PENDING |
| 25 | Vault privacy | With vault items present, browse Gallery/MediaStore, pull `files/vault`, check notifications/logcat during add+preview | Nothing vault-related in MediaStore or notifications; stored files are not playable media; no paths in logcat | ☐ PENDING |
| 26 | Video merge | Merge 3 clips (mixed orientation, one without audio), reorder, remove one, export; cancel a second long merge midway | Playable single MP4, correct order/duration; silent output explained in UI when audio formats differ; cancel leaves no partial Library entry | ☐ PENDING |
| 27 | GIF creation | Create GIFs at 10 fps/480 px looping and non-looping from a 5 s clip | Both open as animated GIFs; only the looping one repeats; file size sane; export appears in Library | ☐ PENDING |
| 28 | Video converter | Convert a non-MP4 or high-bitrate clip to MP4 at Balanced | Output plays in the system player, duration matches, quality choice is honoured | ☐ PENDING |
| 29 | Smart Search + OCR link | OCR a Library photo containing Hindi text; search a word from it; filter by Videos and Last 7 days | Photo found with the "extracted text" reason; filters narrow correctly; cleared filters restore the full pool | ☐ PENDING |
| 30 | Fresh install DB | Uninstall, install this build fresh; then `adb install -r` over v1.0.0-preview.10 with data | Fresh install: no SQLite errors, all screens load. Upgrade: library/collections/settings preserved, no duplicate rows | ☐ PENDING |
| 20 | Upgrade behaviour | Install 1.0.0 over the previous build with existing library data | SQLite migration runs, library/settings/collections preserved, no data loss, no duplicate rows | ☐ PENDING |

## What an emulator can and cannot prove

Even once an emulator is available, these items stay device-only or need a real WhatsApp
status folder:

**An emulator can cover:** 5 (partly, with a seeded MediaStore), 7, 9, 10, 12, 13, 14, 15,
16, 17, 18, 19, and the automated boot/navigation/DB checks. It can also cover 20 when the
previous version is installed with `adb install -r`.

**An emulator cannot cover:**

- **Real status media** (1, 2, 3, 4): the SAF picker on an emulator has no
  `WhatsApp/Media/.Statuses` tree. Testers normally copy sample files into
  `Download/Statuses` and select that instead — record it as a *substitute*.
- **Gallery visibility** (5): the emulator's MediaStore provider differs from OEM galleries
  (MIUI, One UI, OxygenOS), which is where insert failures actually surface.
- **Sharesheet targets** (6): the emulator only offers system stubs.
- **Codec support** (4, 8): x86 emulator images lack several hardware codecs; H.264/HEVC
  trimming behaves differently from a real SoC.
- **Performance and memory** (3, 4, 8, 9): emulator timings and heap limits are not
  representative; large-image OOM cannot be judged there.
- **Notification permission UX** (11) on OEM skins and **biometric lock** (needs hardware).
- **Themed/monochrome launcher icon** (17): most emulator launchers do not render Android 13
  themed icons.
- **Ad-free guarantee** (18): trivially true on an emulator because the ads SDK is never
  initialised, but only a real session proves no third-party traffic.

## Automated coverage that *has* run

These replace nothing on the list above, but they are the gates that were actually executed
against this tree (`docs/PHASE-6-REPORT.md` §9 has the output):

```bash
npm run verify   # i18n 1150 keys × 11 locales, 15 release gates, 14 security gates, 17 UI contracts, unit checks incl. search/GIF/bridge-parity
npm run build    # production web bundle, budgets enforced
npm run smoke    # all routes booted and rendered
```

Items 21–30 above were added for v1.1.0-preview.1 (share intents, vault, merge/GIF/
convert, search+OCR, DB fresh-install/upgrade) and are equally PENDING: no Android
build has run on a device from this environment.
