#!/usr/bin/env node
/**
 * Source doctor — answers one question: "are the native sources on this machine the ones
 * that actually compile?"
 *
 * Why it exists: a build can fail with errors that were fixed weeks earlier, because the
 * working tree is stale (wrong branch, un-pulled clone, a folder copied out of a zip).
 * Gradle only ever reports the symptom. This script names it, and prints file fingerprints
 * so a stale tree can be identified without comparing screenshots of a build log.
 *
 * Usage:  node scripts/doctor.mjs        (npm run doctor)
 * Exit:   0 = sources look current, 1 = stale/broken sources found
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const KOTLIN = 'android/app/src/main/java/app/hdstatussaver/plugins/statussaver';

/**
 * Each entry is a pattern seen in a *failing* build log, with what it means. If any of these
 * is present, the tree predates the compile repair and `assembleDebug` cannot succeed.
 */
const STALE_MARKERS = [
  {
    file: `${KOTLIN}/AdsController.kt`,
    pattern: /loadAndShowConsentFormIfRequired\(\s*activity\s*,\s*params/,
    error: 'UMP consent parameters passed to the form call (AdsController.kt:65 in your log)',
    fix: 'ConsentRequestParameters must go to requestConsentInfoUpdate()',
  },
  {
    file: `${KOTLIN}/AdsController.kt`,
    pattern: /setAdSize\(AdSize\(BANNER_HEIGHT_DP,/,
    error: "unqualified BANNER_HEIGHT_DP (AdsController.kt:96 in your log)",
    fix: 'must be AdsConfig.BANNER_HEIGHT_DP, and the adaptive sizing API',
  },
  {
    file: `${KOTLIN}/DownloadEngine.kt`,
    pattern: /uniqueName\(FileNamePolicy\.sanitize\(request\.fileName\)\)\s*\{/,
    error: 'trailing lambda binds to maxAttempts (DownloadEngine.kt:95/144 in your log)',
    fix: 'pass the predicate as the second argument',
  },
  {
    file: `${KOTLIN}/StatusSaverPlugin.kt`,
    pattern: /getArray\("itemIds"\)\?\.toList\(\)/,
    error: 'JSArray.toList() with uninferable type arguments (StatusSaverPlugin.kt:1095)',
    fix: 'index the array and keep strings only',
  },
  {
    file: `${KOTLIN}/StatusSaverPlugin.kt`,
    pattern: /JSObject\(controller\.state\(\)\)/,
    error: 'nullable controller dereferenced + Map passed to JSObject (StatusSaverPlugin.kt:1332)',
    fix: 'handle the absent controller and fill the JSObject key by key',
  },
  {
    file: `${KOTLIN}/VideoStudio.kt`,
    pattern: /else trackIndex\(extractor, "audio\/"\)\n/,
    error: 'nullable Int track index used as an Int (VideoStudio.kt:176-179)',
    fix: "resolve the miss to -1: trackIndex(...) ?: -1",
  },
];

/** Things that must be true of a current tree, independent of git. */
const REQUIRED = [
  {
    file: `${KOTLIN}/DownloadEngine.kt`,
    pattern: /^import java\.io\.FileOutputStream$/m,
    missing: 'java.io.FileOutputStream is not imported (DownloadEngine.kt:149)',
  },
  {
    file: `${KOTLIN}/AdsController.kt`,
    pattern: /requestConsentInfoUpdate\(/,
    missing: 'the UMP consent-info update call is missing',
  },
  {
    file: `${KOTLIN}/FileNamePolicy.kt`,
    pattern: /fun uniqueName\(\s*desiredName: String,\s*isTaken:/,
    missing: 'uniqueName() must take (desiredName, isTaken, maxAttempts = 999)',
  },
  {
    // The banner block must set gravity on the LayoutParams, not on the FrameLayout itself.
    file: `${KOTLIN}/AdsController.kt`,
    pattern: /FrameLayout\.LayoutParams\([\s\S]{0,200}gravity = Gravity\.BOTTOM/,
    missing: 'banner gravity must be set on FrameLayout.LayoutParams (AdsController.kt:104)',
  },
];

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const problems = [];

const head = git(['rev-parse', 'HEAD']);
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
const dirty = git(['status', '--porcelain']);

console.log('HD Status Saver — source doctor\n');
if (head) {
  console.log(`  repo      ${process.cwd()}`);
  console.log(`  branch    ${branch}`);
  console.log(`  commit    ${head.slice(0, 7)}  ${git(['log', '-1', '--format=%s']) ?? ''}`);
  const changed = dirty ? dirty.split('\n').filter(Boolean).length : 0;
  console.log(`  working   ${changed === 0 ? 'clean' : `${changed} uncommitted change(s)`}`);
} else {
  console.log(`  repo      ${process.cwd()}`);
  console.log('  branch    (not a git repository — a copied folder cannot be `git pull`ed)');
}

console.log('\nnative sources');
const seen = new Set();
for (const { file } of [...STALE_MARKERS, ...REQUIRED]) {
  if (seen.has(file)) continue;
  seen.add(file);
  const name = file.split('/').pop();
  if (!existsSync(file)) {
    problems.push(`${file} is missing`);
    console.log(`  ${name.padEnd(22)} MISSING`);
    continue;
  }
  console.log(`  ${name.padEnd(22)} ${sha256(file)}`);
}

for (const { file, pattern, error, fix } of STALE_MARKERS) {
  if (!existsSync(file)) continue;
  if (pattern.test(readFileSync(file, 'utf8'))) {
    problems.push(`${file.split('/').pop()}: ${error} — ${fix}`);
  }
}

for (const { file, pattern, missing } of REQUIRED) {
  if (!existsSync(file)) continue;
  if (!pattern.test(readFileSync(file, 'utf8'))) {
    problems.push(`${file.split('/').pop()}: ${missing}`);
  }
}

console.log('');
if (problems.length === 0) {
  console.log('verdict: sources are current — `cd android && gradlew.bat assembleDebug` should compile.');
  process.exit(0);
}

console.log('verdict: STALE OR BROKEN SOURCES — this tree cannot compile.\n');
for (const problem of problems) console.log(`  · ${problem}`);
console.log(`
These are the exact errors in the build log, all of which are fixed on main. Get the
current sources, then rebuild:

    cd "D:\\HD Status Saver\\HD-Status-Saver"
    git status                      # local edits? commit or stash them first
    git fetch origin
    git checkout main
    git reset --hard origin/main    # discards local edits - only if you have none worth keeping
    npm ci
    npm run build
    npx cap sync android
    cd android
    gradlew.bat assembleDebug

If this folder is not a git repository, clone it instead of copying it:
    git clone https://github.com/prashantd-17/HD-Status-Saver.git "D:\\HD Status Saver\\current"
`);
process.exit(1);
