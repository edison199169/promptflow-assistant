import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r('.'),
  plugins: [react()],
  resolve: {
    alias: {
      '@prompt-flow/vanilla/styles.css': r('../../packages/vanilla/src/styles.css'),
      '@prompt-flow/core': r('../../packages/core/src/index.ts'),
      '@prompt-flow/shared': r('../../shared/src/index.ts'),
      '@prompt-flow/vanilla': r('../../packages/vanilla/src/index.ts'),
    },
  },
  server: { port: 5182, host: true },
});
