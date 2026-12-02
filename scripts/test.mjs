#!/usr/bin/env node
/**
 * Unit checks, bundled with the esbuild copy that already ships with Angular.
 * Usage: node scripts/test.mjs
 */
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const outDir = await mkdtemp(join(tmpdir(), 'hds-tests-'));
const outFile = join(outDir, 'engine.test.mjs');
const smartFile = join(outDir, 'smart.test.mjs');
const releaseFile = join(outDir, 'release.test.mjs');
const securityFile = join(outDir, 'security.test.mjs');

try {
  await build({
    entryPoints: ['scripts/tests/engine.test.ts'],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    logLevel: 'warning',
  });
  await build({
    entryPoints: ['scripts/tests/smart.test.ts'],
    outfile: smartFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    logLevel: 'warning',
  });

  await build({
    entryPoints: ['scripts/tests/release.test.ts'],
    outfile: releaseFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    logLevel: 'warning',
  });

  await build({
    entryPoints: ['scripts/tests/security.test.ts'],
    outfile: securityFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    logLevel: 'warning',
  });

  const module = await import(pathToFileURL(outFile).href);
  const smartModule = await import(pathToFileURL(smartFile).href);
  const releaseModule = await import(pathToFileURL(releaseFile).href);
  const securityModule = await import(pathToFileURL(securityFile).href);
  const releaseFailures = await releaseModule.runReleaseTests();
  const securityFailures = await securityModule.runSecurityTests();
  console.log(`  release gates : ${releaseModule.releaseCheckNames().length} checks`);
  console.log(`  security gates: ${securityModule.securityCheckNames().length} checks`);
  const failures = [
    ...(await module.runTests()),
    ...(await smartModule.runSmartTests()),
    ...releaseFailures,
    ...securityFailures,
  ];

  if (failures.length) {
    console.log(`\n✖ ${failures.length} unit check(s) failed:`);
    for (const failure of failures) console.log(`  · ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('\n✓ Unit checks passed.');
  }
} finally {
  await rm(outDir, { recursive: true, force: true });
}
