import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r('.'),
  plugins: [vue()],
  resolve: {
    alias: {
      '@prompt-flow/vanilla/styles.css': r('../../packages/vanilla/src/styles.css'),
      '@prompt-flow/core': r('../../packages/core/src/index.ts'),
      '@prompt-flow/shared': r('../../shared/src/index.ts'),
      '@prompt-flow/vanilla': r('../../packages/vanilla/src/index.ts'),
    },
  },
  server: { port: 5181, host: true },
});
