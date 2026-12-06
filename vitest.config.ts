import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: [
      { find: /^@linked\.archi\/workspace$/, replacement: here('./src/index.ts') },
      { find: /^@linked\.archi\/workspace\/testing$/, replacement: here('./src/testing.ts') },
    ],
  },
  test: {
    server: { deps: { inline: ['@linked.archi/kernel'] } },
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    css: { include: [/workspace\.css/] },
  },
});
