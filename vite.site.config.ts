import { copiedPackages, externalOxigraphWasm, kernelAssets } from './scripts/kernel-assets';
import { thirdPartyLicences } from './scripts/third-party-licences';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const licences = thirdPartyLicences(copiedPackages);

// The standalone site: the workspace on a page of its own. Until W02 it runs on the stub source.
export default defineConfig({
  root: here('./standalone'),
  base: './',
  plugins: [vue(), kernelAssets(), externalOxigraphWasm(), licences.page],
  worker: { format: 'es', plugins: () => [externalOxigraphWasm(), licences.worker()] },
  define: { global: 'globalThis' },
  optimizeDeps: {
    // The kernel is excluded so its worker and asset URLs survive (kernel README, *Use*), and Oxigraph so its
    // WebAssembly is served as a file. Excluding the kernel also stops Vite from pre-bundling what the kernel
    // imports, so in development the browser would receive CommonJS packages unconverted and fail on their named
    // imports (`rdf-literal` has no export `fromRdf`). They are listed here so Vite converts them. The production
    // build converts CommonJS anyway. A package that fails the same way later goes here too.
    exclude: ['@linked.archi/kernel', 'oxigraph'],
    include: [
      '@linked.archi/kernel > n3',
      '@linked.archi/kernel > rdf-validate-shacl',
      '@linked.archi/kernel > rdf-validate-shacl > rdf-literal',
      '@linked.archi/kernel > rdf-validate-shacl > debug',
    ],
  },
  resolve: {
    alias: [
      { find: /^@linked\.archi\/workspace$/, replacement: here('./src/index.ts') },
      { find: /^@linked\.archi\/workspace\/testing$/, replacement: here('./src/testing.ts') },
    ],
  },
  server: { host: '127.0.0.1', port: 5176, strictPort: true },
  build: { outDir: here('./dist-site'), emptyOutDir: true, target: 'es2022' },
});
