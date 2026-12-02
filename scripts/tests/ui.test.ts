/**
 * UI-contract gates.
 *
 * These lock in the shell-level fixes made after the device screenshots: the skip link that
 * pinned itself to the top of every screen, the doubled focus rings, the header under the
 * status bar, horizontally clipped labels, and the stage/version labels a shipped product
 * must not show.
 *
 * They are static (source + resource) assertions like the release and security gates: they
 * cannot prove the app looks right on a phone, only that the specific defects cannot come
 * back silently. Visual confirmation is on the device checklist in docs/PRODUCTION-READINESS.md.
 *
 * Run through `npm run verify` (see scripts/test.mjs).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const failures: string[] = [];
const executed: string[] = [];

function test(name: string, run: () => void): void {
  executed.push(name);
  try {
    run();
  } catch (error: unknown) {
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const read = (path: string): string => readFileSync(path, 'utf8');

/** Every `.scss` file under `src/`, keyed by path. */
function stylesheets(dir = 'src'): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      for (const [k, v] of stylesheets(path)) out.set(k, v);
    } else if (entry.endsWith('.scss')) {
      out.set(path, read(path));
    }
  }
  return out;
}

const BASE = 'src/styles/_base.scss';
const SHELL = 'src/app/layout/app-shell.ts';
const TOKENS = 'src/styles/_tokens.scss';

/* ── Skip link ─────────────────────────────────────────────────────────────── */

test('skip link is revealed by keyboard modality, never by focus alone', () => {
  const base = read(BASE);
  assert.ok(
    /html\.is-keyboard \.u-skip-link:focus/.test(base),
    'skip link must be revealed by the html.is-keyboard flag',
  );
  // Every reveal must be gated: each `translateY(0)` has to sit under an is-keyboard rule.
  const reveals = [...base.matchAll(/translateY\(0\)/g)].map((m) => m.index ?? 0);
  assert.ok(reveals.length > 0, 'the link must have a reveal state');
  for (const at of reveals) {
    const selector = base.slice(Math.max(0, at - 400), at);
    assert.ok(
      /is-keyboard[^{}]*\{[^{}]*$/.test(selector),
      'a bare :focus rule pins the skip link to the top of every screen on Android',
    );
  }
});

test('keyboard modality is tracked by a real Tab press and cleared by touch', () => {
  const shell = read(SHELL);
  assert.ok(/is-keyboard/.test(shell), 'shell must set the keyboard-modality flag');
  assert.ok(/event\.key === 'Tab'/.test(shell), 'flag must be set on Tab, not on any key');
  assert.ok(/pointerdown/.test(shell), 'pointer input must clear the flag');
});

test('the accessibility link and its target still exist', () => {
  const shell = read(SHELL);
  assert.ok(
    /class="u-skip-link"[^>]*href="#main-content"/.test(shell),
    'the skip link must stay in the DOM (accessibility contract)',
  );
  assert.ok(
    /id="main-content"[^>]*tabindex="-1"/.test(shell),
    'the skip target must be focusable or the link does nothing',
  );
  assert.ok(!/tabindex="-1"[^>]*class="u-skip-link"/.test(shell), 'skip link must stay reachable');
});

/* ── Focus ─────────────────────────────────────────────────────────────────── */

test('focus geometry is a single token pair', () => {
  const tokens = read(TOKENS);
  assert.ok(/--focus-width:/.test(tokens), 'focus width must be a token');
  assert.ok(/--focus-offset:/.test(tokens), 'focus offset must be a token');
  const base = read(BASE);
  assert.ok(
    /outline:\s*var\(--focus-width\) solid var\(--c-focus-ring\)/.test(base),
    'the one focus rule must use the tokens',
  );
});

test('no component hard-codes an outline width', () => {
  const offenders: string[] = [];
  for (const [path, css] of stylesheets()) {
    // `outline: none | 0` is how a component opts out; any other literal width is drift.
    for (const match of css.matchAll(/outline:\s*(\d+)px/g)) {
      if (match[1] !== '0') offenders.push(`${path}: ${match[0]}`);
    }
  }
  assert.deepEqual(offenders, [], `use var(--focus-width) instead:\n${offenders.join('\n')}`);
});

test('a media tile shows one ring: selection inset, focus outline', () => {
  const tile = read('src/app/shared/ui/media-tile/media-tile.scss');
  assert.ok(
    /\.tile\.is-selected\s*\{[^}]*box-shadow:\s*inset/.test(tile),
    'selection must be an inset shadow, not a second outline',
  );
  assert.ok(
    !/\.tile\.is-selected\s*\{[^}]*outline/.test(tile),
    'an outline here collides with the focus ring and reads as a double border',
  );
  assert.ok(
    /outline:\s*var\(--focus-width\) solid var\(--c-focus-ring\)/.test(tile),
    'focus ring must come from the tokens',
  );
});

/* ── Layout and safe areas ─────────────────────────────────────────────────── */

test('the top bar reserves the status-bar inset', () => {
  const bar = read('src/app/layout/top-bar/top-bar.scss');
  assert.ok(
    /env\(safe-area-inset-top/.test(bar),
    'edge-to-edge draws the page under the status bar; without this the header is covered',
  );
  assert.ok(
    /min-block-size:\s*calc\(var\(--topbar-h\) \+ env\(safe-area-inset-top/.test(bar),
    'the bar must grow by the inset rather than overlap its own content',
  );
});

test('the bottom navigation and page body respect the gesture inset', () => {
  assert.ok(/env\(safe-area-inset-bottom/.test(read('src/app/layout/bottom-nav/bottom-nav.scss')));
  assert.ok(/env\(safe-area-inset-bottom/.test(read('src/app/layout/app-shell.scss')));
  assert.ok(
    /env\(safe-area-inset-left/.test(read(BASE)),
    'landscape safe areas must not clip page content',
  );
});

test('no stylesheet sizes anything with 100vw', () => {
  const offenders = [...stylesheets()].filter(([, css]) => /100vw/.test(css)).map(([p]) => p);
  assert.deepEqual(offenders, [], '100vw includes the scrollbar and forces horizontal overflow');
});

test('horizontal strips are scrollable with an affordance, and wrap when they cannot fit', () => {
  const chips = read('src/app/features/tools/tools.page.scss');
  assert.ok(/scroll-padding-inline:/.test(chips), 'scrolled strips need scroll padding');
  assert.ok(
    /padding-inline:\s*var\(--gutter\) calc\(/.test(chips),
    'trailing space stops the last chip being clipped at the right edge',
  );
  const segmented = read('src/app/shared/ui/segmented/segmented.scss');
  assert.ok(
    /@media \(max-width: 420px\)[\s\S]*flex-wrap: wrap/.test(segmented),
    'segmented filters must wrap on narrow phones instead of clipping labels',
  );
});

/* ── System bars ───────────────────────────────────────────────────────────── */

test('system bars are controlled natively and follow the app theme', () => {
  const kotlin = read(
    'android/app/src/main/java/app/hdstatussaver/plugins/statussaver/StatusSaverPlugin.kt',
  );
  assert.ok(/fun setSystemBars\(call: PluginCall\)/.test(kotlin), 'plugin must expose setSystemBars');
  assert.ok(/SYSTEM_UI_FLAG_LIGHT_STATUS_BAR/.test(kotlin), 'status icons must follow the theme');
  assert.ok(
    /SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR/.test(kotlin),
    'navigation icons must follow the theme',
  );

  const contract = read('src/app/core/native/status-saver.plugin.ts');
  assert.ok(/setSystemBars\(options: \{ light: boolean \}\): Promise<void>/.test(contract));

  const service = read('src/app/core/services/system-bars.service.ts');
  assert.ok(/StatusSaver\.setSystemBars/.test(service));
  assert.ok(/isNativePlatform\(\)/.test(service), 'the service must be inert on the web');
  assert.ok(
    /inject\(ThemeService\)/.test(service),
    'appearance must be driven by the resolved theme, not the OS setting',
  );
});

test('both theme variants declare the bar appearance exactly once', () => {
  for (const dir of ['values', 'values-night']) {
    const path = `android/app/src/main/res/${dir}/styles.xml`;
    assert.ok(existsSync(path), `${path} must exist`);
    const xml = read(path);
    const definitions = xml.match(/<style name="AppTheme\.NoActionBar"/g) ?? [];
    assert.equal(definitions.length, 1, `${path} must define AppTheme.NoActionBar once`);
    assert.ok(/android:windowLightStatusBar/.test(xml), `${path} must set status bar icon mode`);
    assert.ok(/@android:color\/transparent/.test(xml), `${path} must leave the bars transparent`);
  }
});

/* ── Honesty ───────────────────────────────────────────────────────────────── */

test('no build-stage label is left in any rendered string', () => {
  const offenders: string[] = [];
  for (const file of readdirSync('src/app/i18n/translations')) {
    const source = read(`src/app/i18n/translations/${file}`);
    for (const match of source.matchAll(/'[^'\n]*\bPhase\s*\d+[^'\n]*'/g)) {
      offenders.push(`${file}: ${match[0]}`);
    }
  }
  assert.deepEqual(offenders, [], `stage labels must not ship:\n${offenders.join('\n')}`);
});

test('the version has exactly one source', () => {
  const constants = read('src/app/core/constants.ts');
  assert.equal(
    (constants.match(/export const APP_VERSION = '/g) ?? []).length,
    1,
    'APP_VERSION must be declared once',
  );
  assert.ok(!/APP_PHASE/.test(constants), 'the stage constant must be gone');
  const literals = [...readdirSync('src/app', { recursive: true }) as string[]]
    .filter((p) => p.endsWith('.ts') || p.endsWith('.html'))
    .filter((p) => /'1\.0\.0'|"1\.0\.0"/.test(read(join('src/app', p))))
    .filter((p) => !p.includes('constants.ts'));
  assert.deepEqual(literals, [], `version literals outside constants.ts: ${literals.join(', ')}`);
});

test('"Demo build" cannot appear on Android', () => {
  const html = read('src/app/features/home/home.page.html');
  assert.ok(/onDevice\(\)/.test(html), 'the footer must branch on the engine');
  const demoBlock = html.slice(html.indexOf('@else'));
  assert.ok(
    demoBlock.includes('statuses.folder.demo'),
    'the demo disclaimer must live in the browser-only branch',
  );
  const ts = read('src/app/features/home/home.page.ts');
  assert.ok(/engine\.isNative/.test(ts), 'the branch must read the real engine, not a build flag');
});

test('the native engine is chosen whenever the plugin is present', () => {
  const engine = read('src/app/core/engine/media-engine.ts');
  assert.ok(
    /NativeMediaEngine\.isAvailable\(\) \? new NativeMediaEngine\(\) : new DemoMediaEngine\(\)/.test(
      engine,
    ),
    'Android must never silently fall back to the demo engine',
  );
});

test('every catalogue tool is implemented and routed (no coming-soon placeholders)', () => {
  const data = read('src/app/core/data/tools.data.ts');
  assert.doesNotMatch(data, /status: 'soon'/, 'no tool may be labelled coming-soon');
  const ids = [...data.matchAll(/id: '(\w+)'/g)].map((match) => match[1]);
  assert.ok(ids.length >= 23, 'the catalogue keeps all 23 tools');
  const routes =
    read('src/app/core/studio/tool-routes.ts') + read('src/app/core/smart/tool-routes.ts');
  for (const id of ids) {
    assert.match(routes, new RegExp(`^\\s*${id}:\\s*'`, 'm'), `tool ${id} resolves to a real route`);
  }
  for (const page of [
    'src/app/features/tools/tool-detail.page.html',
    'src/app/features/create/create-studio.page.html',
    'src/app/features/home/home.page.html',
  ]) {
    assert.doesNotMatch(read(page), /toolSoon/, `${page} must not show a coming-soon label`);
  }
  assert.doesNotMatch(read('src/app/features/studio/video-studio/video-studio.page.html'), /toolSoon/);
});

export function runUiTests(): string[] {
  return failures;
}

export function uiCheckNames(): string[] {
  return executed;
}
