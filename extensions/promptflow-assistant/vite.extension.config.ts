import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const root = here('.');

/**
 * 把 @prompt-flow/assistant + @prompt-flow/vanilla + core 打成一个 IIFE 文件，
 * 供 MV3 content_scripts 直接按顺序加载（content script 不支持 ES module import）。
 * 输出：extensions/promptflow-assistant/vendor/assistant.js（CSS 由插件自动抽成同目录 assistant.css）
 */
export default defineConfig({
  root,
  configFile: false,
  resolve: {
    alias: {
      '@prompt-flow/assistant/styles.css': here('../../packages/assistant/src/styles.css'),
      '@prompt-flow/assistant': here('../../packages/assistant/src/index.ts'),
      '@prompt-flow/vanilla/styles.css': here('../../packages/vanilla/src/styles.css'),
      '@prompt-flow/vanilla': here('../../packages/vanilla/src/index.ts'),
      '@prompt-flow/core': here('../../packages/core/src/index.ts'),
      '@prompt-flow/shared': here('../../shared/src/index.ts'),
    },
  },
  build: {
    outDir: resolve(root, 'vendor'),
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: resolve(root, 'src/content-entry.ts'),
      name: 'PromptFlowAssistant',
      formats: ['iife'],
      fileName: () => 'assistant.js',
    },
    rollupOptions: {
      output: {
        assetFileNames: (asset) => (asset.name && asset.name.endsWith('.css') ? 'assistant.css' : '[name][extname]'),
      },
    },
  },
});
