/**
 * Unit checks for the code the UI depends on.
 *
 * These run on Node through esbuild (see `scripts/test.mjs`) — no browser, no device.
 * They cover pure logic, the demo engine and two cross-language contracts:
 * every native error code must be mapped to copy, and every Kotlin bridge method must
 * exist in the TypeScript plugin interface.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { DemoMediaEngine } from '../../src/app/core/engine/demo-media.engine';
import { isCancellation, toEngineError } from '../../src/app/core/engine/engine-error';
import { downloadToMediaItem, statusToMediaItem } from '../../src/app/core/engine/media-mapper';
import { errorKeyFor, knownNativeCodes } from '../../src/app/core/native/error-keys';
import { errorKeyIsMapped } from './helpers';
import type { StatusMediaDto } from '../../src/app/core/native/status-saver.types';
import { matchesQuery } from '../../src/app/core/utils/media-search';

const failures: string[] = [];

function test(name: string, run: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(run)
    .then(() => undefined)
    .catch((error: unknown) => {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    });
}

const KOTLIN_DIR = 'android/app/src/main/java/app/hdstatussaver/plugins/statussaver';

const sampleDto: StatusMediaDto = {
  id: 'abc123',
  fileName: 'IMG-20240101-WA0001.jpg',
  mimeType: 'image/jpeg',
  mediaType: 'image',
  sourceUri: 'content://com.android.externalstorage.documents/document/primary%3AStatuses%2Fx.jpg',
  previewUri: 'content://com.android.externalstorage.documents/document/primary%3AStatuses%2Fx.jpg',
  thumbnailUri: 'file:///data/cache/thumb.jpg',
  fileSize: 2048,
  lastModified: 1_700_000_000_000,
  sourceApplication: 'whatsapp',
  origin: 'status',
};

export async function runTests(): Promise<string[]> {
  const engine = new DemoMediaEngine();

  await test('every native error code has localised copy', () => {
    const codes = knownNativeCodes();
    assert.ok(codes.length >= 19, `expected at least 19 codes, got ${codes.length}`);
    for (const code of codes) {
      assert.ok(errorKeyIsMapped(code), `no copy mapped for ${code}`);
    }
  });

  await test('unknown error codes fall back to no copy', () => {
    assert.equal(errorKeyFor('NOT_A_REAL_CODE'), null);
    assert.equal(errorKeyFor(null), null);
  });

  await test('toEngineError normalises plain object rejections', () => {
    const failure = toEngineError({ code: 'WRITE_FAILED', message: 'disk full' });
    assert.equal(failure.code, 'WRITE_FAILED');
    assert.equal(failure.detail, 'disk full');
  });

  await test('cancellations are recognised and not treated as errors', () => {
    assert.equal(isCancellation({ code: 'PICKER_CANCELLED' }), true);
    assert.equal(isCancellation(new Error('boom')), false);
  });

  await test('status DTO maps to the media item the screens render', () => {
    const item = statusToMediaItem(sampleDto, engine);
    assert.equal(item.id, 'abc123');
    assert.equal(item.kind, 'image');
    assert.equal(item.sizeBytes, 2048);
    assert.equal(item.fileName, sampleDto.fileName);
    assert.equal(item.sourceUri, sampleDto.sourceUri);
    assert.equal(item.thumbnailSrc, 'file:///data/cache/thumb.jpg');
    assert.equal(item.availableAt, new Date(1_700_000_000_000).toISOString());
    assert.ok(item.tags.includes('image/jpeg'));
  });

  await test('downloaded record maps to a library item with a stable id', () => {
    const item = downloadToMediaItem(
      {
        id: 'row-1',
        originalFileName: 'clip.mp4',
        savedFileName: 'clip.mp4',
        savedUri: 'content://media/external/video/media/99',
        mimeType: 'video/mp4',
        mediaType: 'video',
        fileSize: 4096,
        downloadedAt: 1_700_000_100_000,
        sourceApplication: 'whatsapp',
        contentHash: null,
      },
      engine,
    );
    assert.equal(item.id, 'dl-row-1');
    assert.equal(item.downloadRecordId, 'row-1');
    assert.equal(item.source, 'download');
    assert.equal(item.kind, 'video');
    assert.equal(item.isDownloaded, true);
  });

  await test('demo engine never claims to write files', () => {
    assert.equal(engine.mode, 'demo');
    assert.equal(engine.writesFiles, false);
    assert.equal(engine.isNative, false);
  });

  await test('demo scan returns real DTO shapes', async () => {
    const outcome = await engine.scan();
    assert.ok(outcome.media.length > 0);
    for (const media of outcome.media) {
      assert.ok(media.id.length > 0);
      assert.ok(['image', 'video'].includes(media.mediaType));
      assert.ok(media.fileName.includes('.'));
      assert.equal(media.origin, 'status');
    }
  });

  await test('demo download returns a labelled simulated record', async () => {
    const outcome = await engine.download(sampleDto);
    assert.equal(outcome.duplicate, false);
    assert.ok(outcome.record.savedUri.startsWith('demo://'));
    assert.equal(outcome.record.originalFileName, sampleDto.fileName);
  });

  await test('favourites toggle deterministically in the demo engine', async () => {
    assert.equal(await engine.toggleFavorite('abc123'), true);
    assert.equal(await engine.toggleFavorite('abc123'), false);
    assert.deepEqual(await engine.favorites(), []);
  });

  await test('search matches file names and tags', () => {
    const item = statusToMediaItem(sampleDto, engine);
    assert.equal(matchesQuery(item, 'wa0001', 'Image'), true);
    assert.equal(matchesQuery(item, 'jpeg', 'Image'), true);
    assert.equal(matchesQuery(item, 'nothing-here', 'Image'), false);
  });

  await test('Kotlin bridge methods match the TypeScript contract', () => {
    const kotlin = readFileSync(`${KOTLIN_DIR}/StatusSaverPlugin.kt`, 'utf8');
    const declared = new Set(
      [...kotlin.matchAll(/@PluginMethod\s*\n\s*fun\s+(\w+)/g)].map((match) => match[1]),
    );
    const tsContract = readFileSync('src/app/core/native/status-saver.plugin.ts', 'utf8');
    assert.ok(declared.size >= 25, `expected at least 25 bridge methods, found ${declared.size}`);
    for (const method of declared) {
      assert.ok(
        new RegExp(`\\b${method}\\s*\\(`).test(tsContract),
        `TypeScript contract is missing ${method}()`,
      );
    }
  });

  await test('every Kotlin error code is handled by the web layer', () => {
    const kotlin = readFileSync(`${KOTLIN_DIR}/StatusSaverErrors.kt`, 'utf8');
    const codes = [...kotlin.matchAll(/^\s{4}([A-Z_]+)\("([A-Z_]+)"\)/gm)].map((match) => match[2]);
    assert.ok(codes.length >= 19, `expected at least 19 Kotlin codes, got ${codes.length}`);
    const handled = new Set(knownNativeCodes());
    for (const code of codes) {
      assert.ok(handled.has(code), `web layer has no mapping for native code ${code}`);
    }
  });

  await test('no Base64 media crosses the bridge', () => {
    const sources = [
      readFileSync('src/app/core/engine/native-media.engine.ts', 'utf8'),
      readFileSync(`${KOTLIN_DIR}/StatusSaverPlugin.kt`, 'utf8'),
      readFileSync(`${KOTLIN_DIR}/DownloadEngine.kt`, 'utf8'),
    ];
    for (const source of sources) {
      // Comments legitimately say "no base64 media", so only executable lines count.
      const code = source
        .split('\n')
        .filter((line) => {
          const trimmed = line.trim();
          return !(
            trimmed.startsWith('*') ||
            trimmed.startsWith('//') ||
            trimmed.startsWith('/*')
          );
        })
        .join('\n');
      assert.equal(/base64|toDataURL|readAsDataURL/i.test(code), false, 'base64 media found');
    }
  });

  return failures;
}
