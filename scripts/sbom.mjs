#!/usr/bin/env node
/**
 * Software Bill of Materials (CycloneDX 1.5) for the shipped dependencies.
 *
 * Scope is what actually runs on a user's device or in their browser: the production npm
 * dependency tree (Angular, Ionic, Capacitor core, fonts, lucide) — not the build toolchain,
 * which never reaches the artefact. Android native dependencies are listed by hand in
 * `components` below because there is no Gradle available here to introspect them; the
 * versions are read from the project's own Gradle files so they cannot silently drift.
 *
 * Usage: node scripts/sbom.mjs [--out docs/sbom.cdx.json]
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const outIndex = process.argv.indexOf('--out');
const outFile = outIndex >= 0 ? process.argv[outIndex + 1] : 'docs/sbom.cdx.json';

function npmTree() {
  const raw = execFileSync('npm', ['ls', '--omit=dev', '--all', '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const tree = JSON.parse(raw);
  const found = new Map();
  const walk = (node) => {
    for (const [name, dependency] of Object.entries(node.dependencies ?? {})) {
      if (dependency.version && !found.has(`${name}@${dependency.version}`)) {
        found.set(`${name}@${dependency.version}`, {
          name,
          version: dependency.version,
          license: dependency.license,
        });
      }
      walk(dependency);
    }
  };
  walk(tree);
  return [...found.values()];
}

function gradleVersions() {
  const variables = readFileSync('android/variables.gradle', 'utf8');
  const build = readFileSync('android/app/build.gradle', 'utf8');
  const read = (name, source) => {
    const match = new RegExp(`${name}\\s*[=:]\\s*['"]?([0-9][^'"\\s]*)`).exec(source);
    return match ? match[1] : 'unknown';
  };
  const components = [
    { name: 'androidx.appcompat:appcompat', version: read('androidxAppCompatVersion', variables) },
    { name: 'androidx.core:core-splashscreen', version: read('coreSplashScreenVersion', variables) },
    {
      name: 'org.jetbrains.kotlin:kotlin-stdlib',
      version:
        /kotlin-gradle-plugin:([0-9][^'"]*)/.exec(readFileSync('android/build.gradle', 'utf8'))?.[1] ??
        'unknown',
    },
  ];
  const declared = [
    ...build.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').matchAll(
      /implementation\s*\(?\s*["']([a-zA-Z0-9_.-]+):([a-zA-Z0-9_.-]+)(?::([^"']+))?["']/g,
    ),
  ]
    .map((match) => ({
      name: `${match[1]}:${match[2]}`,
      // Versions are often a Gradle variable ($androidxCoreVersion) resolved in variables.gradle.
      version: match[3]?.startsWith('$')
        ? read(match[3].slice(1), variables)
        : (match[3] ?? 'unknown'),
    }))
    .filter((dependency) => !components.some((component) => component.name === dependency.name));
  components.push(...declared);

  // Licences as published by the vendors. AndroidX and Kotlin are Apache-2.0; ML Kit and the
  // Google Play services libraries (ads, UMP) ship under Google's proprietary terms.
  const licenses = {
    'androidx': 'Apache-2.0',
    'org.jetbrains.kotlin': 'Apache-2.0',
    'com.google.mlkit': 'LicenseRef-Google-MLKit-Terms',
    'com.google.android.gms': 'LicenseRef-Google-Android-SDK-Terms',
    'com.google.android.ump': 'LicenseRef-Google-Android-SDK-Terms',
  };
  return components.map((component) => {
    const group = Object.keys(licenses).find((prefix) => component.name.startsWith(prefix));
    return {
      type: 'library',
      group: 'android',
      name: component.name,
      version: component.version,
      scope: 'required',
      licenses: group ? [{ license: { id: licenses[group] } }] : undefined,
      properties: [{ name: 'platform', value: 'android' }],
    };
  });
}

function licenseOf(name) {
  for (const candidate of [`node_modules/${name}/package.json`, `node_modules/${name.split('/')[0]}/package.json`]) {
    try {
      const manifest = JSON.parse(readFileSync(candidate, 'utf8'));
      const value = typeof manifest.license === 'string' ? manifest.license : manifest.license?.type;
      if (value) return value;
    } catch {
      // Not installed, or a package without a licence field: leave it undefined.
    }
  }
  return undefined;
}

const npmComponents = npmTree().map((dependency) => {
  const license = dependency.license ?? licenseOf(dependency.name);
  return {
    type: 'library',
    group: 'npm',
    name: dependency.name,
    version: dependency.version,
    scope: 'required',
    licenses: license ? [{ license: { id: license } }] : undefined,
    purl: `pkg:npm/${dependency.name}@${dependency.version}`,
  };
});

const bom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${crypto.randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    tools: [{ name: 'hd-status-saver/scripts/sbom.mjs' }],
    component: {
      type: 'application',
      name: 'HD Status Saver',
      version: readFileSync('package.json', 'utf8').match(/"version":\s*"([^"]+)"/)?.[1] ?? '0.0.0',
      scope: 'required',
    },
  },
  components: [...npmComponents, ...gradleVersions()],
};

writeFileSync(outFile, `${JSON.stringify(bom, null, 2)}\n`, 'utf8');
console.log(`${outFile}: ${bom.components.length} components`);
