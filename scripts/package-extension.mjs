// Produce a versioned, load-ready ZIP of the MV3 extension for GitHub Release.
// Usage: node scripts/package-extension.mjs [outName]
import { readFileSync, existsSync, rmSync, cpSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = resolve(root, 'extensions/promptflow-assistant');
const manifest = JSON.parse(readFileSync(resolve(extDir, 'manifest.json'), 'utf8'));
const outName = process.argv[2] || `promptflow-assistant-extension-v${manifest.version}.zip`;
const distDir = resolve(root, 'dist-release');
const stage = resolve(distDir, 'promptflow-assistant-extension');
const zipPath = resolve(distDir, outName);

rmSync(stage, { recursive: true, force: true });
rmSync(zipPath, { force: true });
mkdirSync(stage, { recursive: true });

// Runtime allow-list: only what Chrome loads. Keeps src/scripts/node_modules out.
const allowTop = [
  'manifest.json',
  'background',
  'content',
  'popup',
  'options',
  'icons',
  'vendor',
];

for (const item of allowTop) {
  const src = resolve(extDir, item);
  if (!existsSync(src)) {
    console.warn(`[package-extension] expected path missing, skipped: ${item}`);
    continue;
  }
  cpSync(src, resolve(stage, item), {
    recursive: true,
    filter: (s) => !/(^|[\\/])\.DS_Store$/.test(s) && !s.includes('node_modules'),
  });
}

// Sanity: manifest + vendor bundle must exist in the staged copy.
for (const required of ['manifest.json', 'vendor/assistant.js', 'vendor/assistant.css']) {
  if (!existsSync(resolve(stage, required))) {
    console.error(`[package-extension] staged extension is missing ${required}. Did you run "npm run build:extension"?`);
    process.exit(1);
  }
}

mkdirSync(distDir, { recursive: true });

// Use system zip if available, otherwise PowerShell Compress-Archive on Windows.
const zip = spawnSync('zip', ['-r', '-q', zipPath, '.'], { cwd: stage, encoding: 'utf8' });
if (zip.status === 0) {
  console.log(`[package-extension] ${zipPath}`);
  process.exit(0);
}

if (process.platform === 'win32') {
  const ps = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-Command', `Compress-Archive -Path '${join(stage, '*')}' -DestinationPath '${zipPath}' -Force`],
    { encoding: 'utf8' },
  );
  if (ps.status !== 0) {
    process.stderr.write(ps.stderr ?? '');
    console.error('[package-extension] Compress-Archive failed.');
    process.exit(ps.status ?? 1);
  }
  console.log(`[package-extension] ${zipPath}`);
  process.exit(0);
}

console.error('[package-extension] "zip" not found and no Windows fallback available.');
process.exit(1);
