import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r('.'),
  resolve: {
    alias: {
      '@prompt-flow/assistant/styles.css': r('../../packages/assistant/src/styles.css'),
      '@prompt-flow/assistant': r('../../packages/assistant/src/index.ts'),
      '@prompt-flow/vanilla/styles.css': r('../../packages/vanilla/src/styles.css'),
      '@prompt-flow/vanilla': r('../../packages/vanilla/src/index.ts'),
      '@prompt-flow/shared/plugins': r('../../shared/src/plugins.ts'),
      '@prompt-flow/shared': r('../../shared/src/index.ts'),
      '@prompt-flow/core': r('../../packages/core/src/index.ts'),
    },
  },
  server: { port: 5185, host: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
