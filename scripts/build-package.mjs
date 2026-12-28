// Build one publishable package: JS/CSS via Vite library mode + .d.ts via tsc.
// Usage: node scripts/build-package.mjs <core|vanilla|assistant>
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2];

const configs = {
  core: { dir: 'packages/core', entry: 'src/index.ts', global: 'PromptFlowCore', css: false },
  vanilla: { dir: 'packages/vanilla', entry: 'src/index.ts', global: 'PromptFlowVanilla', css: true },
  assistant: { dir: 'packages/assistant', entry: 'src/index.ts', global: 'PromptFlowAssistant', css: true },
};

const pkg = configs[target];
if (!pkg) {
  console.error(`[build-package] unknown package "${target}". Expected one of: ${Object.keys(configs).join(', ')}`);
  process.exit(1);
}

const pkgRoot = resolve(root, pkg.dir);
const outDir = resolve(pkgRoot, 'dist');
rmSync(outDir, { recursive: true, force: true });

await build({
  root: pkgRoot,
  configFile: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: {
    alias: {
      '@prompt-flow/core': resolve(root, 'packages/core/src/index.ts'),
      '@prompt-flow/vanilla': resolve(root, 'packages/vanilla/src/index.ts'),
      '@prompt-flow/shared': resolve(root, 'shared/src/index.ts'),
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: true,
    lib: {
      entry: resolve(pkgRoot, pkg.entry),
      name: pkg.global,
      formats: ['es'],
      fileName: () => 'index.js',
    },
    rollupOptions: {
      // Keep workspace deps external so consumers install them from npm.
      external: (id) =>
        id === '@prompt-flow/core' ||
        id.startsWith('@prompt-flow/core/') ||
        id === '@prompt-flow/vanilla' ||
        id.startsWith('@prompt-flow/vanilla/') ||
        id === '@prompt-flow/shared' ||
        id.startsWith('@prompt-flow/shared/'),
      output: {
        assetFileNames: (asset) =>
          asset.name && asset.name.endsWith('.css') ? 'style.css' : '[name][extname]',
      },
    },
  },
});

// Emit declarations into a temp dir, then relocate into the package's dist.
const tmpTypes = resolve(root, 'node_modules/.cache/pf-types', target);
rmSync(tmpTypes, { recursive: true, force: true });

const tsconfig = {
  extends: '../../tsconfig.check.json',
  compilerOptions: {
    noEmit: false,
    emitDeclarationOnly: true,
    declaration: true,
    outDir: tmpTypes,
    rootDir: resolve(root),
    types: ['vite/client'],
  },
  include: ['src'],
};
const tsconfigPath = resolve(pkgRoot, 'tsconfig.build.json');
writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2), 'utf8');

const tscBin = resolve(root, 'node_modules/typescript/bin/tsc');
const res = spawnSync(process.execPath, [tscBin, '-p', tsconfigPath], {
  cwd: pkgRoot,
  encoding: 'utf8',
});
if (res.status !== 0) {
  process.stderr.write(res.stdout ?? '');
  process.stderr.write(res.stderr ?? '');
  console.error(`[build-package] declaration generation failed for ${target}`);
  process.exit(res.status ?? 1);
}

// Move emitted tree <tmp>/<pkg.dir>/src/* -> dist/
const emitted = resolve(tmpTypes, pkg.dir, 'src');
const { cpSync, existsSync } = await import('node:fs');
if (existsSync(emitted)) {
  cpSync(emitted, outDir, { recursive: true });
} else {
  // Fallback: locate index.d.ts under tmpTypes.
  console.warn(`[build-package] expected declaration dir not found: ${emitted}`);
}
rmSync(tmpTypes, { recursive: true, force: true });
rmSync(tsconfigPath, { force: true });

console.log(`[build-package] ${target} built -> ${pkg.dir}/dist`);
