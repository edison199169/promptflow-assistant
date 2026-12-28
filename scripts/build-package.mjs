// Build one publishable package: JS/CSS via Vite library mode + .d.ts declarations.
// Usage: node scripts/build-package.mjs <core|vanilla|assistant|vue|react>
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { rmSync, writeFileSync, cpSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2];

// external: @prompt-flow/* workspace packages plus framework/renderer peers.
const externalPatterns = [
  /^@prompt-flow\/(core|vanilla|shared|assistant)(\/|$)/,
  /^vue(\/|$)/,
  /^@vue\//,
  /^react(\/|$)/,
  /^react-dom(\/|$)/,
  /^@xyflow\//,
];

const configs = {
  core: { dir: 'packages/core', entry: 'src/index.ts', global: 'PromptFlowCore', framework: null, dts: 'tsc' },
  vanilla: { dir: 'packages/vanilla', entry: 'src/index.ts', global: 'PromptFlowVanilla', framework: null, dts: 'tsc' },
  assistant: { dir: 'packages/assistant', entry: 'src/index.ts', global: 'PromptFlowAssistant', framework: null, dts: 'tsc' },
  vue: { dir: 'packages/vue', entry: 'src/index.ts', global: 'PromptFlowVue', framework: 'vue', dts: 'vue-tsc' },
  react: { dir: 'packages/react', entry: 'src/index.ts', global: 'PromptFlowReact', framework: 'react', dts: 'tsc' },
};

const pkg = configs[target];
if (!pkg) {
  console.error(`[build-package] unknown package "${target}". Expected one of: ${Object.keys(configs).join(', ')}`);
  process.exit(1);
}

const pkgRoot = resolve(root, pkg.dir);
const outDir = resolve(pkgRoot, 'dist');
rmSync(outDir, { recursive: true, force: true });

const plugins = [];
if (pkg.framework === 'vue') plugins.push(vue());
if (pkg.framework === 'react') plugins.push(react());

await build({
  root: pkgRoot,
  configFile: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins,
  resolve: {
    alias: {
      '@prompt-flow/core': resolve(root, 'packages/core/src/index.ts'),
      '@prompt-flow/vanilla': resolve(root, 'packages/vanilla/src/index.ts'),
      '@prompt-flow/shared': resolve(root, 'shared/src/index.ts'),
      '@prompt-flow/assistant': resolve(root, 'packages/assistant/src/index.ts'),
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
      external: (id) => externalPatterns.some((re) => re.test(id)),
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
    jsx: target === 'react' ? 'react-jsx' : 'preserve',
  },
  include: ['src'],
};
const tsconfigPath = resolve(pkgRoot, 'tsconfig.build.json');
writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2), 'utf8');

let dtsResult;
if (pkg.dts === 'vue-tsc') {
  const bin = resolve(root, 'node_modules/vue-tsc/bin/vue-tsc.js');
  dtsResult = spawnSync(process.execPath, [bin, '-p', tsconfigPath], { cwd: pkgRoot, encoding: 'utf8' });
} else {
  const tscBin = resolve(root, 'node_modules/typescript/bin/tsc');
  dtsResult = spawnSync(process.execPath, [tscBin, '-p', tsconfigPath], { cwd: pkgRoot, encoding: 'utf8' });
}

if (dtsResult.status !== 0) {
  process.stderr.write(dtsResult.stdout ?? '');
  process.stderr.write(dtsResult.stderr ?? '');
  console.error(`[build-package] declaration generation failed for ${target}`);
  process.exit(dtsResult.status ?? 1);
}

// Move emitted tree <tmp>/<pkg.dir>/src/* -> dist/
const emitted = resolve(tmpTypes, pkg.dir, 'src');
if (existsSync(emitted)) {
  cpSync(emitted, outDir, { recursive: true });
} else {
  console.warn(`[build-package] expected declaration dir not found: ${emitted}`);
}
rmSync(tmpTypes, { recursive: true, force: true });
rmSync(tsconfigPath, { force: true });

console.log(`[build-package] ${target} built -> ${pkg.dir}/dist`);
