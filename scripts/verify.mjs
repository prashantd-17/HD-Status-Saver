#!/usr/bin/env node
/**
 * Repository self-checks for Phase 1.
 *
 * 1. i18n integrity — every locale implements exactly the English key set, with the same
 *    `{placeholders}`, no empty values and no duplicate keys.
 * 2. No hardcoded UI copy — templates may not contain literal text or literal
 *    placeholder/aria-label/title/alt values; every `i18n.t('…')` key must exist.
 * 3. Hygiene — no stray console.log / TODO markers / dead template files.
 *
 * Usage: node scripts/verify.mjs [--only=i18n] [--quiet]
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
const only = onlyArg ? onlyArg.split('=')[1] : null;
const quiet = process.argv.includes('--quiet');

const errors = [];
const warnings = [];
const fails = (message) => errors.push(message);
const warns = (message) => warnings.push(message);

const LANG_CODES = ['en', 'hi', 'mr', 'bn', 'te', 'ta', 'gu', 'kn', 'ml', 'pa', 'ur'];
const TEXT_SCRIPTS = /[A-Za-z\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0E00-\u0E7F\u0600-\u06FF]/;

/* ── Translation parsing ─────────────────────────────────────────────────── */

const parseDict = (source) => {
  const entries = new Map();
  const duplicates = [];
  // Values may wrap onto the next line, so match against the whole file.
  const pattern = /'([^']+)':\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g;
  for (const match of source.matchAll(pattern)) {
    const key = match[1];
    const raw = match[2];
    const value = raw
      .slice(1, -1)
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
      .replace(/\s+/g, ' ')
      .trim();
    if (entries.has(key)) duplicates.push(key);
    entries.set(key, value);
  }
  return { entries, duplicates };
};

const placeholders = (value) =>
  [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

const checkI18n = async () => {
  const dir = join(root, 'src/app/i18n/translations');
  const files = (await readdir(dir)).filter((file) => file.endsWith('.ts')).map((f) => f.replace('.ts', ''));
  const missingFiles = LANG_CODES.filter((code) => !files.includes(code));
  const extraFiles = files.filter((file) => !LANG_CODES.includes(file));
  if (missingFiles.length) fails(`i18n: missing locale files → ${missingFiles.join(', ')}`);
  if (extraFiles.length) warns(`i18n: locale files not in the supported list → ${extraFiles.join(', ')}`);

  const dicts = new Map();
  for (const code of LANG_CODES) {
    const source = await readFile(join(dir, `${code}.ts`), 'utf8');
    const { entries, duplicates } = parseDict(source);
    dicts.set(code, entries);
    if (duplicates.length) fails(`i18n/${code}: duplicate keys → ${[...new Set(duplicates)].join(', ')}`);
  }

  const base = dicts.get('en');
  if (!base || base.size === 0) {
    fails('i18n: English dictionary could not be parsed');
    return;
  }

  for (const [code, entries] of dicts) {
    if (code === 'en') continue;
    const missing = [...base.keys()].filter((key) => !entries.has(key));
    const extra = [...entries.keys()].filter((key) => !base.has(key));
    if (missing.length) fails(`i18n/${code}: ${missing.length} missing key(s) → ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''}`);
    if (extra.length) fails(`i18n/${code}: ${extra.length} unknown key(s) → ${extra.slice(0, 6).join(', ')}${extra.length > 6 ? '…' : ''}`);

    for (const [key, value] of entries) {
      if (!value.trim()) fails(`i18n/${code}: empty value for "${key}"`);
      const expected = base.get(key);
      if (expected === undefined) continue;
      if (placeholders(expected) !== placeholders(value)) {
        fails(`i18n/${code}: placeholder mismatch for "${key}" ({${placeholders(expected) || 'none'}} vs {${placeholders(value) || 'none'}})`);
      }
      if (code !== 'en' && value === expected && expected.length > 12 && /^[\x20-\x7E]+$/.test(expected)) {
        warns(`i18n/${code}: "${key}" is identical to English — check it was translated`);
      }
    }
  }

  const english = [...base.keys()];
  if (english.some((key) => !key.includes('.'))) fails('i18n: keys must be namespaced (e.g. "common.save")');
  return base;
};

/* ── Template scanning ───────────────────────────────────────────────────── */

const walk = async (dir, extension) => {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(full, extension)));
    else if (entry.name.endsWith(extension)) found.push(full);
  }
  return found;
};

const ALLOWED_LITERAL_TEXT = [
  // Brand/product-name literals live in constants.ts, never in templates.
];

const isTrivial = (text) => {
  const cleaned = text.replace(/[·•|,.:;()[\]{}<>/\\\-–—+%×→←&]/g, '').trim();
  if (!cleaned) return true;
  if (!TEXT_SCRIPTS.test(cleaned)) return true; // digits / symbols only
  return ALLOWED_LITERAL_TEXT.includes(cleaned);
};

const checkTemplates = async (knownKeys) => {
  const files = await walk(join(root, 'src/app'), '.html');
  if (!files.length) fails('templates: no .html templates found');

  for (const file of files) {
    const rel = relative(root, file);
    const source = await readFile(file, 'utf8');
    const withoutComments = source.replace(/<!--[\s\S]*?-->/g, '');

    // Literal attributes that should be bound to i18n.
    for (const match of withoutComments.matchAll(/\s(placeholder|aria-label|title|alt)="([^"]*)"/g)) {
      const [, attribute, value] = match;
      if (!value.trim()) continue;
      if (value.includes('{{')) continue;
      if (attribute === 'alt' && value.trim()) {
        // Decorative images use alt=""; anything else must be translated.
        fails(`${rel}: literal alt text "${value}" — use an aria label from i18n`);
        continue;
      }
      fails(`${rel}: literal ${attribute}="${value}" — bind it to i18n instead`);
    }

    // Literal text nodes: strip interpolations, control-flow headers, bindings and tags.
    const withoutInterpolation = withoutComments
      .replace(/\{\{[\s\S]*?\}\}/g, ' ')
      .replace(/@(if|else if|else|for|switch|case|default|defer|empty|placeholder|loading|error|let)\b[^{]*\{/g, '\n')
      .replace(/\s[([#][\w.$()%\]-]+="[^"]*"/g, ' ')
      .replace(/<[^>]*>/g, '\n');
    for (const line of withoutInterpolation.split('\n')) {
      const text = line.trim();
      if (!text || isTrivial(text)) continue;
      fails(`${rel}: hardcoded text "${text.slice(0, 60)}" — move it into the dictionaries`);
    }

    // Every literal translation key used in a template must exist.
    for (const match of withoutComments.matchAll(/\bi18n\.t\(\s*'([^']+)'/g)) {
      const key = match[1];
      if (!knownKeys.has(key)) fails(`${rel}: unknown translation key "${key}"`);
    }
  }
};

/* ── Source hygiene ──────────────────────────────────────────────────────── */

const checkSources = async (knownKeys) => {
  const files = await walk(join(root, 'src/app'), '.ts');
  for (const file of files) {
    const rel = relative(root, file);
    const source = await readFile(file, 'utf8');
    if (/console\.log\(/.test(source)) fails(`${rel}: console.log left in source`);
    if (/\bTODO\b|\bFIXME\b/.test(source)) warns(`${rel}: TODO/FIXME marker present`);
    for (const match of source.matchAll(/\bi18n\.t\(\s*'([^']+)'/g)) {
      if (!knownKeys.has(match[1])) fails(`${rel}: unknown translation key "${match[1]}"`);
    }
  }

  // No unused spec files / leftover CLI templates.
  for (const legacy of ['src/app/app.spec.ts', 'src/app/app.html', 'src/app/app.scss']) {
    try {
      await readFile(join(root, legacy));
      fails(`${legacy}: leftover scaffold file should not exist`);
    } catch {
      // expected
    }
  }
};

/* ── Run ─────────────────────────────────────────────────────────────────── */

const knownKeys = (await checkI18n()) ?? new Map();

if (only !== 'i18n') {
  await checkTemplates(knownKeys);
  await checkSources(knownKeys);
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

if (!quiet) {
  console.log('\nHD Status Saver — Phase 1 verification');
  console.log(`  dictionaries : ${knownKeys.size} keys`);
  console.log(`  errors       : ${errors.length}`);
  console.log(`  warnings     : ${warnings.length}`);
}

for (const warning of warnings) console.log(`  ⚠ ${warning}`);
for (const error of errors) console.log(`  ✖ ${error}`);

if (errors.length) {
  console.log(`\nVerification failed with ${plural(errors.length, 'error')}.`);
  process.exit(1);
}

console.log('\n✓ Verification passed.');
