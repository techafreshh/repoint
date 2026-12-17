import { readFileSync } from 'node:fs';

interface PackageManifest {
  version?: string;
}

// Resolves to the repo-root package.json from both src/ (dev, tests) and
// dist/ (build), so the version has exactly one source of truth.
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as PackageManifest;

export const VERSION = manifest.version ?? '0.0.0';
