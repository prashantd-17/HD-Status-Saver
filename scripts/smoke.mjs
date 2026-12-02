/**
 * Route smoke test.
 *
 * Every route is booted in its own process (Angular bootstraps once per document) and the
 * visible text is checked for the screen the route is meant to show. A blank body, a thrown
 * DI error or an unknown route all fail the run — which is how the missing `STUDIO_ENGINE`
 * provider was caught during Phase 3.
 *
 * Usage: npm run smoke   (after npm run build)
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HARNESS = fileURLToPath(new URL('./smoke-harness.mjs', import.meta.url));

const ROUTES = [
  ['/', 'Statuses ready to save'],
  ['/statuses', 'Statuses'],
  ['/create', 'Start with a tool'],
  ['/library', 'Library'],
  ['/tools', 'All tools'],
  ['/settings', 'Settings'],
  ['/studio/photo', 'Photo editor'],
  ['/studio/status', 'Status creator'],
  ['/studio/quote', 'Quote card'],
  ['/studio/meme', 'Meme'],
  ['/studio/collage', 'Collage'],
  ['/studio/resize', 'Image utilities'],
  ['/studio/compress', 'Compress image'],
  ['/studio/convert', 'Convert image'],
  ['/studio/video', 'Video studio'],
  ['/smart', 'Smart tools'],
  ['/smart/ocr', 'Text from image'],
  ['/smart/captions', 'Caption writer'],
  ['/smart/description', 'Status description'],
  ['/smart/hashtags', 'Hashtags'],
  ['/smart/enhance', 'Enhance photo'],
  ['/smart/background', 'Remove background'],
  ['/smart/info', 'Media information'],
  ['/smart/assistant', 'Status assistant'],
  ['/settings/preferences', 'Refresh on open'],
  ['/settings/storage', 'What this app keeps on this device'],
  ['/settings/privacy', 'What the app does with your data'],
  ['/settings/help', 'Common questions'],
  ['/settings/about', 'About'],
  ['/library/collections', 'Collections'],
  ['/library/trash', 'Recently deleted'],
  ['/library/downloads', 'Everything this app has saved'],
  ['/onboarding', 'Your statuses, on your phone'],
];

let failures = 0;
for (const [route, expected] of ROUTES) {
  let raw;
  try {
    raw = execFileSync(process.execPath, [HARNESS, route], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60_000,
    });
  } catch (error) {
    console.log(`✖ ${route} — harness crashed: ${String(error.message).slice(0, 120)}`);
    failures += 1;
    continue;
  }
  const line = raw.split('\n').find((row) => row.startsWith('{"route"'));
  if (!line) {
    console.log(`✖ ${route} — no render output`);
    failures += 1;
    continue;
  }
  const { text, length } = JSON.parse(line);
  if (length > 150 && text.includes(expected)) {
    console.log(`✓ ${route} — ${expected}`);
  } else {
    console.log(`✖ ${route} — expected "${expected}", got ${length} chars: ${text.slice(0, 120)}`);
    failures += 1;
  }
}
console.log(failures === 0 ? '\n✓ All routes rendered.' : `\n✖ ${failures} route(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
