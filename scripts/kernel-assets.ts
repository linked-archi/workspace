import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
const require = createRequire(import.meta.url);
const root = dirname(require.resolve('@linked.archi/kernel/package.json'));
const editorRoot = dirname(require.resolve('@linked.archi/la-gram-session/package.json'));
const studioRoot = dirname(require.resolve('@linked.archi/metamodel-studio/package.json'));
// The Metamodel Studio's page as its own package lists it: what a browser loads, without the command line and the
// engine's entry for Node that the package also holds (PD-21).
const studioFiles: readonly string[] = require(join(studioRoot, 'scripts/page.js')).pageFiles(studioRoot);
/** The folders of the packages whose files `kernelAssets` copies into a build. */
export const copiedPackages: readonly string[] = [root, editorRoot, studioRoot];
/** A folder of each build, from a package: the whole of `dir`, or the `files` of it that are named. */
const directories: readonly { prefix: string; dir: string; files?: readonly string[] }[] = [
  { prefix: 'assets', dir: join(root, 'assets') },
  { prefix: 'fixtures', dir: join(root, 'fixtures') },
  { prefix: 'la-gram-session', dir: join(editorRoot, 'site') },
  { prefix: 'metamodel-studio', dir: studioRoot, files: studioFiles },
];
const contentTypes: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  // The licence notices that go with the studio's page.
  '': 'text/plain', '.md': 'text/markdown',
};

/** Serve the WASM as a same-origin file in both the page and the separate worker build. */
export function externalOxigraphWasm(): Plugin {
  return {
    name: 'linked-archi-oxigraph-wasm',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/oxigraph/web.js')) {
        return code.replace("'web_bg.wasm'", "'web_bg.wasm?no-inline'").replace('"web_bg.wasm"', '"web_bg.wasm?no-inline"');
      }
    },
  };
}

/** Serve the pinned kernel assets, the staged editor and the Metamodel Studio's page in each workspace build. */
export function kernelAssets(): Plugin {
  return {
    name: 'linked-archi-kernel-assets',
    generateBundle() {
      const emit = (dir: string, prefix: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const file = join(dir, entry.name);
          const name = `${prefix}/${entry.name}`;
          if (entry.isDirectory()) emit(file, name);
          else this.emitFile({ type: 'asset', fileName: name, source: readFileSync(file) });
        }
      };
      for (const { dir, prefix, files } of directories) {
        if (!files) emit(dir, prefix);
        else for (const file of files) this.emitFile({ type: 'asset', fileName: `${prefix}/${file}`, source: readFileSync(join(dir, file)) });
      }
    },
    configureServer(server) {
      server.middlewares.use((req,res,next)=>{
        const pathname=new URL(req.url??'/','http://localhost').pathname;
        const directory = directories.find(({ prefix }) => pathname.startsWith(`/${prefix}/`));
        if (!directory || pathname.includes('..')) return next();
        const name = pathname.slice(directory.prefix.length + 2);
        if (directory.files && !directory.files.includes(name)) return next();
        try {
          const file = join(directory.dir, name);
          const data = readFileSync(file);
          res.setHeader('Content-Type', contentTypes[extname(file)] ?? 'text/turtle');
          res.end(data);
        } catch {
          next();
        }
      });
    },
  };
}
