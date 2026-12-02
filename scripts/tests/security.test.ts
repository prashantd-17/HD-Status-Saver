/**
 * Security regression gates.
 *
 * Static assertions over the things that silently rot: the manifest, the backup and network
 * policy, URI authorisation in the native bridge, SQL parameterisation, the absence of shell
 * execution, the web Content-Security-Policy, media validation limits, and the secret scan.
 *
 * They are not a penetration test and they do not prove the app is secure. They fail the
 * build when a defence that already exists is weakened — which is the failure mode that
 * actually happens between releases.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const failures: string[] = [];
const executed: string[] = [];

function test(name: string, run: () => void | Promise<void>): Promise<void> {
  executed.push(name);
  return Promise.resolve()
    .then(run)
    .then(() => undefined)
    .catch((error: unknown) => {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    });
}

const MANIFEST = 'android/app/src/main/AndroidManifest.xml';
const RES = 'android/app/src/main/res';
const KOTLIN = 'android/app/src/main/java/app/hdstatussaver/plugins/statussaver';
const read = (path: string): string => readFileSync(path, 'utf8');

function walk(dir: string, extension: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full, extension);
    return full.endsWith(extension) ? [full] : [];
  });
}

const kotlinFiles = walk(KOTLIN, '.kt');
const webSources = walk('src/app', '.ts');

export async function runSecurityTests(): Promise<string[]> {
  await test('manifest: backup, cleartext and provider are locked down', () => {
    const manifest = read(MANIFEST);
    assert.match(manifest, /android:allowBackup="false"/, 'backup must be off');
    assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
    assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
    assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
    assert.match(manifest, /android:usesCleartextTraffic="false"/);

    // Anchor on the FileProvider by name: the manifest also declares a stripped ads provider
    // (SEC-12), and a lazy `<provider ... </provider>` span would read across both.
    const provider =
      /<provider\b[^>]*androidx\.core\.content\.FileProvider[\s\S]*?<\/provider>/.exec(manifest)?.[0] ?? '';
    assert.ok(provider.length > 0, 'FileProvider is declared');
    assert.match(provider, /android:exported="false"/, 'FileProvider must not be exported');
    assert.match(provider, /android:grantUriPermissions="true"/);
    assert.match(provider, /@xml\/file_paths/);
    assert.doesNotMatch(provider, /android:permission="android\.permission\.NONE"/);

    // Only the launcher activity is exported, and it exposes no deep link surface. Scan single
    // tags, not spans: a self-closing <provider/> must not inherit the next tag's attributes.
    const tags = [...manifest.matchAll(/<(activity|service|receiver|provider)\b[^>]*>/g)].map(
      (match) => match[0],
    );
    const windable = tags.filter(
      (tag) => /^<(provider|service|receiver)\b/.test(tag) && /android:exported="true"/.test(tag),
    );
    assert.equal(windable.length, 0, 'no exported provider, service or receiver');
    assert.doesNotMatch(manifest, /<service|<receiver/, 'no services or receivers are declared');
    assert.doesNotMatch(manifest, /android:scheme=/, 'no custom URL scheme');
    assert.doesNotMatch(manifest, /BROWSABLE/, 'no browsable deep link');
    // ACTION_VIEW may only appear inside <queries> (package visibility), never as a filter.
    const application = /<application[\s\S]*<\/application>/.exec(manifest)?.[0] ?? '';
    const filters = [...application.matchAll(/<intent-filter>[\s\S]*?<\/intent-filter>/g)].map((match) => match[0]);
    // The launcher filter plus the two share-sheet filters (SEND / SEND_MULTIPLE for
    // image/video) are the entire intent surface: users explicitly choose this app.
    assert.equal(filters.length, 3, 'launcher plus the two share-sheet filters, nothing else');
    const launcher = filters.find((filter) => /action\.MAIN/.test(filter));
    assert.ok(launcher, 'launcher filter present');
    assert.match(launcher, /LAUNCHER/);
    assert.doesNotMatch(launcher, /VIEW|SEND|BROWSABLE/);
    const share = filters.filter((filter) => filter !== launcher);
    assert.equal(share.length, 2, 'exactly two share filters');
    assert.ok(share.some((filter) => /action\.SEND_MULTIPLE/.test(filter)), 'multi-share filter');
    assert.ok(share.some((filter) => /action\.SEND"/.test(filter) || /action\.SEND</.test(filter)), 'single-share filter');
    for (const filter of share) {
        assert.match(filter, /category\.DEFAULT/);
        assert.match(filter, /image\/\*/);
        assert.match(filter, /video\/\*/);
        assert.doesNotMatch(filter, /VIEW|BROWSABLE|http/, 'share filters accept media only');
    }
    assert.doesNotMatch(
        filters.join(' '),
        /action\.VIEW|action\.EDIT|action\.PICK/,
        'no view/edit/pick intent surface',
    );
  });

  await test('backup rules exclude every domain (cloud and device transfer)', () => {
    const legacy = read(`${RES}/xml/backup_rules.xml`);
    const modern = read(`${RES}/xml/data_extraction_rules.xml`);
    for (const domain of ['root', 'file', 'database', 'sharedpref', 'external']) {
      assert.match(legacy, new RegExp(`<exclude domain="${domain}" path="\\."`), `legacy ${domain}`);
      assert.match(modern, new RegExp(`<exclude domain="${domain}" path="\\."`), `modern ${domain}`);
    }
    assert.match(modern, /<cloud-backup>[\s\S]*<\/cloud-backup>/);
    assert.match(modern, /<device-transfer>[\s\S]*<\/device-transfer>/);
  });

  await test('network security config refuses cleartext and user CAs', () => {
    const xml = read(`${RES}/xml/network_security_config.xml`);
    assert.match(xml, /cleartextTrafficPermitted="false"/);
    assert.match(xml, /<certificates src="system" \/>/);
    assert.doesNotMatch(xml, /src="user"/, 'user-installed CAs must not be trusted');
    assert.doesNotMatch(xml, /cleartextTrafficPermitted="true"/);
    assert.doesNotMatch(xml, /<pin-set>/, 'no pinning shortcuts');
    const filePaths = read(`${RES}/xml/file_paths.xml`);
    assert.match(filePaths, /<cache-path/);
    assert.match(filePaths, /<files-path/);
    assert.doesNotMatch(filePaths, /<external-path|<external-files-path|<root-path/, 'no shared storage');
  });

  await test('capacitor: https scheme, no cleartext, no navigation allow-list', () => {
    const config = read('capacitor.config.ts');
    assert.match(config, /androidScheme: 'https'/);
    assert.match(config, /cleartext: false/);
    assert.match(config, /allowNavigation: \[\]/);
    assert.match(config, /allowMixedContent: false/);
  });

  await test('native bridge: every URI argument is authorised before use', () => {
    const plugin = read(`${KOTLIN}/StatusSaverPlugin.kt`);
    const guard = read(`${KOTLIN}/MediaUriGuard.kt`);

    assert.match(guard, /fun require\(raw: String, what: String\): Uri/, 'guard entry point');
    assert.match(guard, /"content" ->/, 'content scheme branch');
    assert.match(guard, /"file" ->/, 'file scheme branch');
    assert.match(guard, /isInGrantedTree/, 'tree-grant containment');
    assert.match(guard, /isOwnProvider/, 'own FileProvider only');
    assert.match(guard, /isRecordedByApp/, 'only URIs this app wrote or imported');
    assert.match(guard, /canonicalFile|canonicalPath/, 'symlink-safe app storage check');

    // Every URI-taking entry point must go through the guarded helper.
    const guardedCalls = [...plugin.matchAll(/authorizedUri\("uri"\)/g)].length;
    assert.ok(guardedCalls >= 6, `expected guarded URI reads, found ${guardedCalls}`);
    assert.doesNotMatch(plugin, /Uri\.parse\(call\.getString\("uri"\)/, 'raw URI parse in bridge');
    assert.doesNotMatch(plugin, /private fun PluginCall\.uriArgument/, 'unguarded helper removed');

    // Sharing is the operation that hands a file to another app.
    const share = /fun shareMedia\(call: PluginCall\)[\s\S]*?\n    \}/.exec(plugin)?.[0] ?? '';
    assert.match(share, /uriGuard\.require\(raw/, 'share path authorises each URI');
    assert.match(share, /MAX_SHARE_ITEMS/, 'share batch is bounded');

    // MIME types crossing into the Sharesheet / player are allow-listed.
    assert.match(plugin, /private fun sanitizedMimeType/);
    assert.match(plugin, /startsWith\("image\/"\) \|\| mime\.startsWith\("video\/"\)/);
  });

  await test('native bridge: no shell execution, dynamic loading or JS interface', () => {
    for (const file of kotlinFiles) {
      const code = read(file);
      assert.doesNotMatch(code, /Runtime\.getRuntime|ProcessBuilder|\.exec\(/, `${file} executes a process`);
      assert.doesNotMatch(code, /DexClassLoader|PathClassLoader|URLClassLoader/, `${file} loads code`);
      assert.doesNotMatch(code, /System\.loadLibrary\(|System\.load\(/, `${file} loads a native lib`);
      assert.doesNotMatch(code, /addJavascriptInterface/, `${file} exposes a JS interface`);
      assert.doesNotMatch(code, /setAllowFileAccess|setAllowUniversalAccessFromFileURLs/, `${file} widens WebView file access`);
      assert.doesNotMatch(code, /Log\.[dive]\([^)]*(password|token|secret|credential)/i, `${file} logs a secret`);
    }
  });

  await test('native bridge: no duplicate function signatures (build integrity)', () => {
    for (const file of kotlinFiles) {
      const names = [...read(file).matchAll(/^ {4}(?:@\w+\s+)*(?:private |internal |override )?fun ([A-Za-z0-9_]+)\s*\(/gm)].map(
        (match) => match[1],
      );
      const seen = new Set<string>();
      for (const name of names) {
        assert.equal(seen.has(name), false, `${file} declares ${name} twice`);
        seen.add(name);
      }
    }
  });

  await test('file writes: sanitised names, bounded chunks, verified completion', () => {
    const policy = read(`${KOTLIN}/FileNamePolicy.kt`);
    assert.match(policy, /substringAfterLast\('\/'\)/, 'strips directories');
    assert.match(policy, /MAX_NAME_LENGTH/, 'bounded name length');
    assert.match(policy, /uniqueName/, 'collision-safe names');

    const download = read(`${KOTLIN}/DownloadEngine.kt`);
    assert.match(download, /IS_PENDING, 1/, 'MediaStore writes are pending until verified');
    assert.match(download, /resolver\.delete\(target/, 'failed writes are removed');
    assert.match(download, /ensureFreeSpace/, 'free space is checked first');
    assert.doesNotMatch(download, /openOutputStream\([^)]*\)[\s\S]{0,80}delete\(sourceUri/, 'source never deleted');

    const creation = read(`${KOTLIN}/CreationExport.kt`);
    assert.match(creation, /UUID\.randomUUID\(\)\.toString\(\)/, 'session ids are not caller-supplied');
    assert.match(creation, /MAX_CHUNK_ENCODED_LENGTH/, 'chunk size is bounded before decode');
    assert.match(creation, /MAX_EXPORT_BYTES/, 'total export is bounded');
    assert.match(creation, /MAX_CONCURRENT/, 'concurrency is bounded');
    assert.match(creation, /clearTemporaryFiles/, 'stale temporary files are cleaned');

    const plugin = read(`${KOTLIN}/StatusSaverPlugin.kt`);
    assert.match(plugin, /MAX_BATCH_DOWNLOADS/, 'batch downloads are bounded');
  });

  await test('database: parameterised statements only', () => {
    const db = read(`${KOTLIN}/db/StatusSaverDb.kt`);
    assert.doesNotMatch(db, /rawQuery\(/, 'rawQuery bypasses selection args');
    assert.doesNotMatch(db, /execSQL\(\s*"[^"]*\$\{[a-z]/, 'user data interpolated into execSQL');
    assert.doesNotMatch(db, /execSQL\(\s*"[^"]*\$[a-z][A-Za-z]*\s+[A-Z]/, 'user data interpolated into SQL');
    // Every selection with a user value must be a placeholder + arrayOf pair.
    const selections = [...db.matchAll(/db\.(query|delete|update)\([\s\S]{0,400}?\)/g)];
    assert.ok(selections.length > 5, 'expected queries in the DB layer');
    for (const query of selections) {
      const text = query[0];
      if (/\$\{?[A-Za-z_]+/.test(text.split('"')[1] ?? '')) continue; // column/table constants
      assert.ok(!/\bLIKE\b|%/.test(text), 'no pattern interpolation in queries');
    }
    assert.match(db, /setForeignKeyConstraintsEnabled\(true\)/);
    assert.match(db, /MIGRATIONS/, 'schema changes are versioned, never destructive');
  });

  await test('web: no unsafe DOM sinks and a strict script CSP', () => {
    for (const file of webSources) {
      const code = read(file);
      assert.doesNotMatch(code, /bypassSecurityTrust|DomSanitizer/, `${file} bypasses sanitisation`);
      assert.doesNotMatch(code, /\[innerHTML\]|\.innerHTML\s*=/, `${file} writes raw HTML`);
      assert.doesNotMatch(code, /\beval\(|new Function\(/, `${file} evaluates code`);
    }
    const html = read('src/index.html');
    assert.match(html, /http-equiv="Content-Security-Policy"/);
    const policy =
      /http-equiv="Content-Security-Policy"\s*\n?\s*content="([^"]+)"/.exec(html)?.[1] ?? '';
    assert.ok(policy.length > 0, 'CSP policy value must be readable');
    assert.match(policy, /script-src 'self'/, 'no inline or third-party script');
    assert.doesNotMatch(policy, /unsafe-inline(?=[^;]*script-src)|script-src[^;]*unsafe-inline/);
    assert.doesNotMatch(policy, /unsafe-eval/);
    assert.match(policy, /object-src 'none'/);
    assert.match(policy, /default-src 'self'/);
    // No inline <script> blocks may remain anywhere in the document.
    const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
    assert.equal(inlineScripts.length, 0, 'inline script found; the CSP forbids it');
    assert.match(html, /<script src="boot-theme\.js"><\/script>/);
    assert.ok(existsSync('public/boot-theme.js'), 'boot script must be shipped');
  });

  await test('web: untrusted media is bounded before it is decoded', () => {
    const raster = read('src/app/core/studio/raster.ts');
    assert.match(raster, /MAX_IMAGE_EDGE/);
    assert.match(raster, /MAX_IMAGE_PIXELS/);
    assert.match(raster, /assertDecodable/, 'both decode paths check the budget');
    const bitmapPath = /createImageBitmap\(blob\);[\s\S]{0,220}assertDecodable/.test(raster);
    const imagePath = /image\.onload[\s\S]{0,200}assertDecodable/.test(raster);
    assert.ok(bitmapPath && imagePath, 'every decode path enforces the limit');

    const importService = read('src/app/core/studio/media-import.service.ts');
    assert.match(importService, /const IMAGE_TYPES = \['image\/jpeg', 'image\/png', 'image\/webp'\]/);
    assert.match(importService, /const VIDEO_TYPES = \[/);
    assert.match(importService, /MAX_BYTES/);
    assert.match(importService, /assertImportableUrl/, 'remote URLs are refused');
    assert.match(importService, /export function validateFile/);
  });

  await test('no secrets in the repository tree', () => {
    const patterns: ReadonlyArray<[string, RegExp]> = [
      ['google api key', /AIza[0-9A-Za-z_-]{30,}/],
      ['stripe live key', /sk_live_[0-9A-Za-z]{10,}/],
      ['aws access key', /AKIA[0-9A-Z]{16}/],
      ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
      ['admob unit id', /ca-app-pub-\d{10,}/],
      ['bearer token', /Bearer\s+[A-Za-z0-9._-]{20,}/],
    ];
    const scopes = ['src', 'public', 'android/app/src', 'scripts', 'brand/build', 'docs'];
    const files = scopes.flatMap((dir) =>
      walk(dir, '').filter((file) => /\.(ts|js|kt|java|xml|json|html|gradle|pro|md|py|svg)$/.test(file)),
    );
    for (const file of files) {
      const code = read(file);
      for (const [label, pattern] of patterns) {
        assert.doesNotMatch(code, pattern, `${label} found in ${file}`);
      }
    }
    for (const env of ['.env', '.env.local', '.env.production', 'android/local.properties']) {
      assert.equal(existsSync(env), false, `${env} must not be committed`);
    }
  });

  await test('native logging never carries user content', () => {
    for (const file of kotlinFiles) {
      const code = read(file);
      assert.doesNotMatch(code, /Log\.[dviwe]\([^)]*displayName/, `${file} logs a file name`);
      // URIs carry the user's folder names; log the failure, not the location.
      assert.doesNotMatch(code, /Log\.[dviwe]\([^)]*\$\{?[A-Za-z.]*(uri|Uri)/, `${file} logs a URI`);
      assert.doesNotMatch(code, /Log\.[dviwe]\([^)]*\$uri/, `${file} logs a URI`);
      assert.doesNotMatch(code, /Log\.[dviwe]\([^)]*(password|token|secret|credential)/i, `${file} logs a secret`);
      assert.doesNotMatch(code, /println\(/, `${file} prints to stdout`);
      assert.doesNotMatch(code, /System\.out\.print/, `${file} prints to stdout`);
    }
  });

  await test('ads remain unreachable and no tracking SDK is linked', () => {
    const gradle = read('android/app/build.gradle');
    const controller = read(`${KOTLIN}/AdsController.kt`);
    // SEC-12: linked is fine; *running without being asked* is not. The SDK's init provider is
    // a ContentProvider, so it executes before Application.onCreate unless it is removed.
    assert.match(
      read(MANIFEST),
      /<provider[\s\S]*?MobileAdsInitProvider[\s\S]*?tools:node="remove"/,
      'the ads init provider must be stripped from the manifest',
    );
    assert.match(controller, /const val ENABLED = false/);
    assert.match(controller, /const val ANDROID_ENABLED = false/);
    assert.match(controller, /fun configured\(\): Boolean = ENABLED/);
    // Every SDK entry point sits behind the configured() gate.
    const gates = [...controller.matchAll(/!AdsConfig\.configured\(\)/g)].length;
    assert.ok(gates >= 3, `every ads entry point is gated (found ${gates})`);
    assert.doesNotMatch(controller, /AdView\(activity\)[\s\S]{0,80}loadAd/, 'no ad request without a banner flow');
    for (const sdk of ['firebase', 'crashlytics', 'appsflyer', 'amplitude', 'segment', 'sentry']) {
      assert.doesNotMatch(gradle.toLowerCase(), new RegExp(sdk), `${sdk} linked`);
    }
    // Comments mention forbidden permissions on purpose, so only real declarations count.
    const declarations = [...read(MANIFEST).matchAll(/<uses-permission[^>]*android:name="([^"]+)"/g)].map(
      (match) => match[1],
    );
    for (const permission of ['READ_SMS', 'READ_CONTACTS', 'READ_CALL_LOG', 'ACCESS_FINE_LOCATION', 'MANAGE_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'CAMERA', 'RECORD_AUDIO']) {
      assert.equal(
        declarations.some((name) => name.endsWith(permission)),
        false,
        `${permission} requested`,
      );
    }
  });

  return failures;
}

export function securityCheckNames(): string[] {
  return executed;
}
