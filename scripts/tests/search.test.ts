/**
 * Unit checks for Smart Search, the GIF encoder, and the TS↔Kotlin bridge contract.
 *
 * Search and GIF encoding are pure logic that also runs on a phone. The bridge parity check
 * is the only thing standing between the TypeScript surface and the Kotlin plugin silently
 * drifting apart — every declared method must exist on both sides.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import type { MediaItem } from '../../src/app/core/models/media.model';
import {
  DEFAULT_FILTERS,
  runSearch,
  tokenize,
  type SearchContext,
  type SearchFilters,
} from '../../src/app/core/smart/search-index';
import { encodeGif, type GifFrame } from '../../src/app/core/studio/gif-encoder';

const failures: string[] = [];

function test(name: string, run: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(run)
    .then(() => undefined)
    .catch((error: unknown) => {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    });
}

const NOW = Date.parse('2026-06-15T12:00:00.000Z');

function item(partial: Partial<MediaItem> & { id: string }): MediaItem {
  return {
    kind: 'image',
    src: `/media/${partial.id}.jpg`,
    width: 100,
    height: 100,
    sizeBytes: 1024 * 500,
    availableAt: '2026-06-14T10:00:00.000Z',
    source: 'whatsapp',
    collectionIds: [],
    tags: [],
    ...partial,
  };
}

const CTX: SearchContext = {
  favourites: new Set(['fav-1']),
  collectionNames: new Map([['trips', 'Goa trips']]),
  ocrText: new Map([['ocr-1', 'happy birthday wishes for you']]),
  nowMs: NOW,
};

const ITEMS: readonly MediaItem[] = [
  item({ id: 'name-1', fileName: 'birthday-party.jpg', tags: ['fun'] }),
  item({ id: 'tag-1', fileName: 'img-204.jpg', tags: ['birthday'] }),
  item({ id: 'ocr-1', fileName: 'img-991.jpg' }),
  item({ id: 'fav-1', fileName: 'sunset.jpg', kind: 'image' }),
  item({ id: 'vid-1', fileName: 'birthday-clip.mp4', kind: 'video', sizeBytes: 30 * 1024 * 1024 }),
  item({ id: 'status-1', fileName: 'status-birthday.jpg', origin: 'status' }),
  item({ id: 'coll-1', fileName: 'beach.jpg', collectionIds: ['trips'] }),
];

function search(text: string, extra: Partial<SearchFilters> = {}) {
  return runSearch(ITEMS, { ...DEFAULT_FILTERS, text, ...extra }, CTX);
}

function solidFrame(width: number, height: number, rgb: [number, number, number]): GifFrame {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = rgb[0];
    rgba[i * 4 + 1] = rgb[1];
    rgba[i * 4 + 2] = rgb[2];
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

export async function runSearchTests(): Promise<string[]> {
  /* ── tokenize ─────────────────────────────────────────────────────────── */

  await test('tokenize: keeps Indic and Arabic-script words intact', () => {
    assert.deepEqual(tokenize('जन्मदिन मुबारक'), ['जन्मदिन', 'मुबारक']);
    assert.deepEqual(tokenize('வணக்கம் World 2026'), ['வணக்கம்', 'world', '2026']);
    assert.deepEqual(tokenize('سالگرہ مبارک'), ['سالگرہ', 'مبارک']);
    assert.deepEqual(tokenize('  !!!  '), []);
  });

  /* ── search ───────────────────────────────────────────────────────────── */

  await test('search: a filename hit outranks a tag hit, which outranks nothing', () => {
    const hits = search('birthday');
    const ids = hits.map((hit) => hit.item.id);
    assert.equal(ids[0], 'name-1', 'filename match first');
    assert.ok(ids.includes('tag-1'), 'tag match present');
    assert.ok(ids.includes('ocr-1'), 'ocr match present');
    assert.ok(ids.includes('vid-1'), 'video filename match present');
    assert.ok(!ids.includes('fav-1'), 'unrelated item absent');
    const name = hits.find((hit) => hit.item.id === 'name-1');
    assert.ok(name?.matched.includes('name'));
    const ocr = hits.find((hit) => hit.item.id === 'ocr-1');
    assert.ok(ocr?.matched.includes('ocr'), 'ocr match is labelled as ocr');
  });

  await test('search: every token must match (AND semantics)', () => {
    const hits = search('birthday party');
    assert.deepEqual(
      hits.map((hit) => hit.item.id),
      ['name-1'],
    );
    assert.deepEqual(search('birthday zebra'), []);
  });

  await test('search: filters restrict kind, source, favourites, collection, recency, size', () => {
    assert.deepEqual(
      search('birthday', { kind: 'video' }).map((hit) => hit.item.id),
      ['vid-1'],
    );
    assert.deepEqual(
      search('', { source: 'statuses' }).map((hit) => hit.item.id),
      ['status-1'],
    );
    assert.deepEqual(
      search('', { favouritesOnly: true }).map((hit) => hit.item.id),
      ['fav-1'],
    );
    assert.deepEqual(
      search('', { collectionId: 'trips' }).map((hit) => hit.item.id),
      ['coll-1'],
    );
    assert.deepEqual(search('', { minBytes: 10 * 1024 * 1024 }).map((hit) => hit.item.id), ['vid-1']);
    assert.deepEqual(search('goa').map((hit) => hit.item.id), ['coll-1'], 'collection name is searchable');
  });

  await test('search: sorts by newest, largest and name', () => {
    const newest = search('', { sort: 'newest' });
    const times = newest.map((hit) => Date.parse(hit.item.availableAt));
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
    const largest = search('', { sort: 'largest' });
    assert.equal(largest[0].item.id, 'vid-1');
    const byName = search('', { sort: 'name' });
    assert.equal(byName[0].item.fileName, 'beach.jpg');
  });

  await test('search: empty query with no filters returns the whole pool (browse mode)', () => {
    assert.equal(search('').length, ITEMS.length);
  });

  /* ── GIF encoder ──────────────────────────────────────────────────────── */

  await test('gif: a two-frame encode is a valid looping GIF89a', async () => {
    const blob = encodeGif([solidFrame(4, 3, [200, 30, 30]), solidFrame(4, 3, [30, 30, 200])], 25, true);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(String.fromCharCode(...bytes.slice(0, 6)), 'GIF89a');
    assert.equal(bytes[6] | (bytes[7] << 8), 4, 'logical width');
    assert.equal(bytes[8] | (bytes[9] << 8), 3, 'logical height');
    const text = String.fromCharCode(...bytes);
    assert.ok(text.includes('NETSCAPE2.0'), 'looping extension present');
    assert.equal(bytes[bytes.length - 1], 0x3b, 'trailer byte');
    const separators = [...bytes].filter((byte) => byte === 0x2c).length;
    assert.ok(separators >= 2, 'at least two image descriptors');
    assert.equal(blob.type, 'image/gif');
  });

  await test('gif: loop=false omits the NETSCAPE block; empty input throws', async () => {
    const blob = encodeGif([solidFrame(2, 2, [0, 0, 0])], 10, false);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.ok(!String.fromCharCode(...bytes).includes('NETSCAPE2.0'));
    assert.throws(() => encodeGif([], 10, true), /GIF_NO_FRAMES/);
  });

  /* ── bridge parity ────────────────────────────────────────────────────── */

  await test('bridge: every TypeScript plugin method exists in Kotlin and vice versa', () => {
    const ts = readFileSync('src/app/core/native/status-saver.plugin.ts', 'utf8');
    const kt = readFileSync(
      'android/app/src/main/java/app/hdstatussaver/plugins/statussaver/StatusSaverPlugin.kt',
      'utf8',
    );
    const tsMethods = new Set(
      [...ts.matchAll(/^\s{2}([a-zA-Z]\w*)\s*\(/gm)].map((match) => match[1]),
    );
    const ktMethods = new Set(
      [...kt.matchAll(/@PluginMethod\s*\n\s*fun (\w+)\(/g)].map((match) => match[1]),
    );
    assert.ok(tsMethods.size > 40, 'typescript surface parsed');
    assert.ok(ktMethods.size > 40, 'kotlin surface parsed');
    // Capacitor's Plugin base class implements the listener plumbing — no @PluginMethod needed.
    for (const builtin of ['addListener', 'removeListener', 'removeAllListeners']) {
      tsMethods.delete(builtin);
    }
    for (const name of tsMethods) assert.ok(ktMethods.has(name), `kotlin missing ${name}`);
    for (const name of ktMethods) assert.ok(tsMethods.has(name), `typescript missing ${name}`);
  });

  await test('bridge: vault, merge, gif, convert, share-intake and cancel are all wired', () => {
    const ts = readFileSync('src/app/core/native/status-saver.plugin.ts', 'utf8');
    for (const name of [
      'vaultState',
      'vaultSetup',
      'vaultUnlock',
      'vaultUnlockBiometric',
      'vaultLock',
      'vaultList',
      'vaultAdd',
      'vaultPreview',
      'vaultRestore',
      'vaultRemove',
      'vaultReset',
      'mergeVideos',
      'createGif',
      'convertVideo',
      'getSharedMedia',
      'cancelMediaJobs',
    ]) {
      assert.match(ts, new RegExp(`\\b${name}\\s*\\(`), `bridge declares ${name}`);
    }
  });

  await test('native: vault encryption is AES-GCM with a Keystore key, PIN never stored raw', () => {
    const vault = readFileSync(
      'android/app/src/main/java/app/hdstatussaver/plugins/statussaver/VaultStore.kt',
      'utf8',
    );
    assert.match(vault, /AES\/GCM\/NoPadding/);
    assert.match(vault, /AndroidKeyStore/);
    assert.match(vault, /PBKDF2WithHmacSHA256/);
    assert.doesNotMatch(vault, /putString\([^)]*pin[^)]*,\s*pin\)/i, 'the PIN itself is never persisted');
    assert.doesNotMatch(vault, /Base64\.encode/, 'no base64 encoding in native code');
  });

  await test('native: no kotlin comment ever nests (a /* inside a block comment swallows code)', () => {
    // Kotlin block comments nest, so a stray "image/*" inside a KDoc silently comments out
    // everything until some later */ — this exact bug broke the plugin once. Scan every
    // Kotlin file with a tiny lexer that skips strings, chars and line comments.
    const root = 'android/app/src/main/java/app/hdstatussaver/plugins/statussaver';
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.kt')) files.push(full);
      }
    };
    walk(root);
    assert.ok(files.length > 20, 'kotlin sources found');
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      let depth = 0;
      let state: 'code' | 'string' | 'char' | 'line' | 'raw' = 'code';
      for (let i = 0; i < src.length; i += 1) {
        const ch = src[i];
        const next = src[i + 1] ?? '';
        if (state === 'line') {
          if (ch === '\n') state = 'code';
          continue;
        }
        if (state === 'string') {
          if (ch === '\\') i += 1;
          else if (ch === '"') state = 'code';
          continue;
        }
        if (state === 'raw') {
          if (src.startsWith('\"\"\"', i)) {
            state = 'code';
            i += 2;
          }
          continue;
        }
        if (state === 'char') {
          if (ch === '\\') i += 1;
          else if (ch === "'") state = 'code';
          continue;
        }
        if (depth > 0) {
          if (ch === '/' && next === '*') {
            throw new Error(`${file}: nested comment opens — following code would be swallowed`);
          }
          if (ch === '*' && next === '/') {
            depth -= 1;
            i += 1;
          }
          continue;
        }
        if (ch === '/' && next === '/') state = 'line';
        else if (ch === '/' && next === '*') depth = 1;
        else if (src.startsWith('\"\"\"', i)) {
          state = 'raw';
          i += 2;
        } else if (ch === '"') state = 'string';
        else if (ch === "'") state = 'char';
      }
      assert.equal(depth, 0, `${file}: unclosed block comment`);
    }
  });

  await test('native: share-sheet filters accept image/video SEND intents only', () => {
    const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    assert.match(manifest, /action\.SEND"/);
    assert.match(manifest, /action\.SEND_MULTIPLE/);
    assert.doesNotMatch(manifest, /android\.permission\.MANAGE_EXTERNAL_STORAGE/);
    assert.doesNotMatch(manifest, /usesCleartextTraffic="true"/);
  });

  return failures;
}
