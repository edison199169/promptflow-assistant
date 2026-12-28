import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import react from '@vitejs/plugin-react';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [vue(), react()],
  resolve: {
    alias: {
      // 测试直接跑各包源码，无需先构建 dist
      '@prompt-flow/core': r('./packages/core/src/index.ts'),
      '@prompt-flow/vue': r('./packages/vue/src/index.ts'),
      '@prompt-flow/react': r('./packages/react/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: [
      'packages/vue/src/**/*.spec.ts',
      'packages/react/src/**/*.test.tsx',
    ],
    css: false,
    restoreMocks: true,
  },
});
