import { copiedPackages, externalOxigraphWasm, kernelAssets } from './scripts/kernel-assets';
import { thirdPartyLicences } from './scripts/third-party-licences';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));
const licences = thirdPartyLicences(copiedPackages);

// The element bundle carries its own Vue, so a page with no build step can load it with one script tag
// (Req 1.1). Library mode leaves process.env alone, and Vue reads it, so it is fixed here.
export default defineConfig({
  base: './',
  plugins: [vue(), kernelAssets(), externalOxigraphWasm(), licences.page],
  worker: { format: 'es', plugins: () => [externalOxigraphWasm(), licences.worker()] },
  optimizeDeps: { exclude: ['@linked.archi/kernel', 'oxigraph'] },
  define: {
    // rdf-validate-shacl falls back to the Node global when the worker has no window.
    global: 'globalThis',
    'process.env.NODE_ENV': JSON.stringify('production'),
    __VUE_OPTIONS_API__: 'true',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    // Match the worker's asset naming so the browser can reuse the same Oxigraph binary.
    rollupOptions: { output: { assetFileNames: 'assets/[name]-[hash][extname]' } },
    lib: {
      entry: { 'la-workspace': src('index.ts'), testing: src('testing.ts') },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
  },
});
