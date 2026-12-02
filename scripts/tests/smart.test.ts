/**
 * Unit checks for the Phase 4 smart tools.
 *
 * Everything here is pure logic that also runs on a phone, so a pass here means the maths and
 * the data are sound — not that the UI is pleasant or that a device renders it fast.
 */
import assert from 'node:assert/strict';

import { generateCaptions } from '../../src/app/core/smart/caption-engine';
import { generateHashtags, topicSlug } from '../../src/app/core/smart/hashtag-engine';
import { analyseImage, applyEnhance, autoSettings, boxBlur, NEUTRAL_ENHANCE, type RgbaImage } from '../../src/app/core/smart/enhance';
import { buildMatte, compositeMatte, estimateBackground } from '../../src/app/core/smart/matte';
import { aspectRatio, formatBytes, formatDuration, megapixels, readExif } from '../../src/app/core/smart/media-facts';
import { areSimilar, dHash, hammingDistance, sha256Hex, similarity, sizeVerdict } from '../../src/app/core/smart/perceptual';
import { OCR_SUPPORTED_LANGUAGES, OCR_UNSUPPORTED_LANGUAGES } from '../../src/app/core/smart/smart-ocr.service';
import { CAPTION_CATEGORIES, CAPTION_TONES } from '../../src/app/core/smart/smart-types';

const failures: string[] = [];

function test(name: string, run: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(run)
    .then(() => undefined)
    .catch((error: unknown) => {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    });
}

/** Flat-colour test image with an optional rectangle painted on top. */
function syntheticImage(
  width: number,
  height: number,
  background: [number, number, number],
  block?: { x: number; y: number; width: number; height: number; colour: [number, number, number] },
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const inside =
        block && x >= block.x && x < block.x + block.width && y >= block.y && y < block.y + block.height;
      const colour = inside && block ? block.colour : background;
      data[offset] = colour[0];
      data[offset + 1] = colour[1];
      data[offset + 2] = colour[2];
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

export async function runSmartTests(): Promise<string[]> {
  /* ── captions ─────────────────────────────────────────────────────────── */

  await test('captions: deterministic for a seed, different for another', () => {
    const request = {
      category: 'motivation' as const,
      tone: 'simple' as const,
      length: 'medium' as const,
      topic: 'morning run',
      language: 'en',
      seed: 42,
      count: 4,
    };
    const first = generateCaptions(request);
    const repeat = generateCaptions(request);
    const other = generateCaptions({ ...request, seed: 43 });
    assert.equal(first.suggestions.length, 4);
    assert.deepEqual(
      first.suggestions.map((item) => item.text),
      repeat.suggestions.map((item) => item.text),
      'same seed must reproduce the same lines',
    );
    assert.notDeepEqual(
      first.suggestions.map((item) => item.text),
      other.suggestions.map((item) => item.text),
      'a new seed should offer new lines',
    );
    for (const suggestion of first.suggestions) assert.ok(suggestion.text.trim().length > 0);
  });

  await test('captions: every category and tone produces something', () => {
    for (const category of CAPTION_CATEGORIES) {
      for (const tone of CAPTION_TONES) {
        const result = generateCaptions({ category, tone, length: 'long', topic: 'pune', language: 'en', seed: 7, count: 2 });
        assert.equal(result.suggestions.length, 2);
        for (const suggestion of result.suggestions) assert.ok(suggestion.text.length > 10, `${category}/${tone} is too short`);
      }
    }
  });

  await test('captions: Hindi uses Devanagari and Urdu falls back honestly', () => {
    const hindi = generateCaptions({ category: 'love', tone: 'emotional', length: 'short', topic: '', language: 'hi', seed: 1, count: 2 });
    assert.equal(hindi.fellBackToEnglish, false);
    assert.ok(/[\u0900-\u097F]/.test(hindi.suggestions[0].text), 'Hindi output must be Devanagari');

    const urdu = generateCaptions({ category: 'love', tone: 'emotional', length: 'short', topic: '', language: 'ur', seed: 1, count: 2 });
    assert.equal(urdu.fellBackToEnglish, true, 'Urdu has no bank yet and must say so');
    assert.equal(urdu.language, 'en');
  });

  /* ── hashtags ─────────────────────────────────────────────────────────── */

  await test('hashtags: topic slug, dedupe and limits', () => {
    const result = generateHashtags({ category: 'travel', topic: 'Rainy day in Pune!', language: 'en', seed: 3, count: 12 });
    assert.ok(result.tags.length > 0 && result.tags.length <= 12);
    assert.ok(result.tags.includes('#rainydayinpune'), 'topic slug should be included');
    assert.equal(new Set(result.tags.map((tag) => tag.toLowerCase())).size, result.tags.length, 'no duplicates');
    for (const tag of result.tags) {
      assert.ok(tag.startsWith('#'), `${tag} must start with #`);
      assert.ok(!/\s/.test(tag), `${tag} must not contain spaces`);
    }
  });

  await test('hashtags: native-script sets for Hindi', () => {
    const result = generateHashtags({ category: 'festival', topic: '', language: 'hi', seed: 2, count: 10 });
    assert.equal(result.fellBackToEnglish, false);
    assert.ok(result.tags.some((tag) => /[\u0900-\u097F]/.test(tag)), 'Hindi tags should be in Devanagari');
  });

  await test('hashtags: slug rules are conservative', () => {
    assert.equal(topicSlug(''), '');
    assert.equal(topicSlug('a'), '');
    assert.equal(topicSlug('Goa Trip 2026'), 'goatrip2026');
    assert.equal(topicSlug('सुंदर दिवस'), '', 'native-script topics cannot be slugged safely');
  });

  /* ── perceptual hashing ───────────────────────────────────────────────── */

  await test('perceptual: identical images match, a different frame does not', () => {
    const a = syntheticImage(64, 64, [30, 90, 60], { x: 8, y: 8, width: 24, height: 24, colour: [230, 40, 40] });
    const b = syntheticImage(64, 64, [30, 90, 60], { x: 8, y: 8, width: 24, height: 24, colour: [230, 40, 40] });
    const c = syntheticImage(64, 64, [240, 240, 240], { x: 30, y: 30, width: 20, height: 20, colour: [10, 10, 10] });
    const hashA = dHash(a.data, a.width, a.height);
    const hashB = dHash(b.data, b.width, b.height);
    const hashC = dHash(c.data, c.width, c.height);
    assert.equal(hammingDistance(hashA, hashB), 0);
    assert.ok(areSimilar(hashA, hashB));
    assert.ok(!areSimilar(hashA, hashC), `unrelated frames must not read as similar (${similarity(hashA, hashC)})`);
  });

  await test('perceptual: sha256 matches the known vector', async () => {
    const bytes = new TextEncoder().encode('abc');
    assert.equal(
      await sha256Hex(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  await test('perceptual: size verdict thresholds', () => {
    assert.equal(sizeVerdict(1 * 1024 * 1024, 'image'), 'ok');
    assert.equal(sizeVerdict(9 * 1024 * 1024, 'image'), 'large');
    assert.equal(sizeVerdict(25 * 1024 * 1024, 'image'), 'oversized');
    assert.equal(sizeVerdict(200 * 1024 * 1024, 'video'), 'large');
  });

  /* ── enhancement ──────────────────────────────────────────────────────── */

  await test('enhance: analysis finds the tone and auto settings stay neutral on a good frame', () => {
    const image = syntheticImage(32, 32, [120, 120, 120]);
    const stats = analyseImage(image);
    assert.ok(stats.meanLuma > 110 && stats.meanLuma < 130);
    const auto = autoSettings(stats);
    assert.ok(Number.isFinite(auto.brightness) && Number.isFinite(auto.contrast));
    assert.ok(auto.exposure >= 0, 'a mid-grey frame should not be pulled down');
  });

  await test('enhance: brightness raises the mean and never mutates the source', () => {
    const image = syntheticImage(16, 16, [90, 90, 90]);
    const before = image.data[0];
    const brighter = applyEnhance(image, { ...NEUTRAL_ENHANCE, brightness: 40 });
    assert.equal(image.data[0], before, 'input pixels must stay untouched');
    const meanBefore = analyseImage(image).meanLuma;
    const meanAfter = analyseImage(brighter).meanLuma;
    assert.ok(meanAfter > meanBefore + 10, `expected brighter output (${meanBefore} → ${meanAfter})`);
  });

  await test('enhance: saturation, sharpen and blur keep geometry', () => {
    const image = syntheticImage(24, 18, [200, 60, 60]);
    const processed = applyEnhance(image, { ...NEUTRAL_ENHANCE, saturation: 60, sharpen: 50, denoise: 30 });
    assert.equal(processed.width, 24);
    assert.equal(processed.height, 18);
    assert.equal(processed.data.length, image.data.length);
    const blurred = boxBlur(image.data, image.width, image.height, 1);
    assert.equal(blurred.length, image.data.length);
    assert.equal(blurred[0], 200, 'flat areas survive a box blur');
  });

  /* ── background matting ───────────────────────────────────────────────── */

  await test('matte: a solid background is removed and the subject is kept', () => {
    const image = syntheticImage(40, 40, [40, 80, 200], { x: 12, y: 12, width: 16, height: 16, colour: [220, 60, 40] });
    const background = estimateBackground(image);
    assert.ok(Math.abs(background.r - 40) <= 12 && Math.abs(background.b - 200) <= 12, 'border estimate should be the frame colour');

    const matte = buildMatte(image, { tolerance: 40, feather: 0, shrink: 0 });
    // 16×16 subject inside 40×40 frame = 16 % kept.
    assert.ok(matte.keptRatio > 0.1 && matte.keptRatio < 0.25, `kept ${matte.keptRatio}`);

    const transparent = compositeMatte(image, matte.mask, { kind: 'transparent' });
    assert.equal(transparent.data[3], 0, 'corner pixel must become transparent');
    const centre = (20 * 40 + 20) * 4 + 3;
    assert.equal(transparent.data[centre], 255, 'subject centre must stay opaque');
  });

  await test('matte: colour replacement fills the removed area', () => {
    const image = syntheticImage(20, 20, [20, 20, 20], { x: 6, y: 6, width: 8, height: 8, colour: [250, 250, 250] });
    const matte = buildMatte(image, { tolerance: 30, feather: 0, shrink: 0 });
    const filled = compositeMatte(image, matte.mask, { kind: 'colour', colour: [10, 200, 120] });
    assert.equal(filled.data[0], 10);
    assert.equal(filled.data[1], 200);
    assert.equal(filled.data[2], 120);
    assert.equal(filled.data[3], 255);
  });

  /* ── media facts ──────────────────────────────────────────────────────── */

  await test('facts: ratio, megapixels, byte and duration formatting', () => {
    assert.equal(aspectRatio(1080, 1920), '9:16');
    assert.equal(aspectRatio(1920, 1080), '16:9');
    assert.equal(aspectRatio(1000, 1000), '1:1');
    assert.equal(megapixels(4000, 3000), 12);
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatDuration(93000), '1:33');
  });

  await test('facts: EXIF reader rejects non-JPEG input instead of guessing', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    assert.deepEqual(readExif(png), {});
    assert.deepEqual(readExif(new Uint8Array()), {});
  });

  /* ── OCR coverage claims ──────────────────────────────────────────────── */

  await test('ocr: supported and unsupported scripts never overlap', () => {
    const supported = new Set<string>(OCR_SUPPORTED_LANGUAGES);
    for (const language of OCR_UNSUPPORTED_LANGUAGES) {
      assert.ok(!supported.has(language), `${language} cannot be both`);
    }
    assert.equal(OCR_UNSUPPORTED_LANGUAGES.length, 8, 'the eight non-covered scripts must be listed');
  });

  return failures;
}
