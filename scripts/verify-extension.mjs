// Validate the MV3 extension manifest references and JS syntax.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = resolve(root, 'extensions/promptflow-assistant');
const manifestPath = resolve(extDir, 'manifest.json');

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (err) {
  console.error('manifest.json is invalid JSON:', err.message);
  process.exit(1);
}

const required = ['manifest_version', 'name', 'version'];
for (const key of required) {
  if (manifest[key] === undefined) {
    console.error(`manifest.json missing required field: ${key}`);
    process.exit(1);
  }
}
if (manifest.manifest_version !== 3) {
  console.error('Only Manifest V3 is supported.');
  process.exit(1);
}

const refs = [];
const pushRef = (p) => {
  if (typeof p === 'string') refs.push(p);
  else if (Array.isArray(p)) p.forEach(pushRef);
};

pushRef(manifest.background?.service_worker);
pushRef(manifest.options_ui?.page);
pushRef(manifest.action?.default_popup);
pushRef(manifest.action?.default_icon);
pushRef(manifest.icons);
if (Array.isArray(manifest.content_scripts)) {
  for (const cs of manifest.content_scripts) {
    pushRef(cs.js);
    pushRef(cs.css);
  }
}
if (manifest.web_accessible_resources) {
  for (const war of manifest.web_accessible_resources) pushRef(war.resources);
}

let missing = 0;
for (const rel of new Set(refs)) {
  // Glob resources are checked by directory existence only.
  if (rel.includes('*')) continue;
  const abs = resolve(extDir, rel);
  if (!existsSync(abs)) {
    console.error(`Missing referenced file: ${rel}`);
    missing++;
  }
}
if (missing > 0) process.exit(1);

// Syntax-check every first-party JS entry (vendor bundle is already built).
const jsFiles = [
  manifest.background?.service_worker,
  ...(manifest.content_scripts?.flatMap((c) => c.js ?? []) ?? []),
  'popup/popup.js',
  'options/options.js',
].filter(Boolean);

for (const rel of new Set(jsFiles)) {
  const abs = resolve(extDir, rel);
  if (!existsSync(abs)) continue;
  const res = spawnSync(process.execPath, ['--check', abs], { encoding: 'utf8' });
  if (res.status !== 0) {
    console.error(`Syntax error in ${rel}`);
    process.stderr.write(res.stderr ?? '');
    process.exit(1);
  }
}

console.log(`[verify-extension] OK — ${manifest.name} v${manifest.version}, ${new Set(refs).size} referenced assets.`);
