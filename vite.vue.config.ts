import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The Vue plugin uses the host application's Vue and the element bundle, never copies of them (WD-1).
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    sourcemap: true,
    lib: {
      entry: { vue: fileURLToPath(new URL('./src/vue.ts', import.meta.url)) },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
    rollupOptions: { external: ['vue', '@linked.archi/workspace'] },
  },
});
