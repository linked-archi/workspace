import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
const require = createRequire(import.meta.url);
const root = dirname(require.resolve('@linked.archi/kernel/package.json'));
const editorRoot = dirname(require.resolve('@linked.archi/la-gram-session/package.json'));
const directories = [
  { prefix: 'assets', dir: join(root, 'assets') },
  { prefix: 'fixtures', dir: join(root, 'fixtures') },
  { prefix: 'la-gram-session', dir: join(editorRoot, 'site') },
];
const contentTypes: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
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

/** Serve the pinned kernel assets and staged editor in each workspace build. */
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
      for (const { dir, prefix } of directories) emit(dir, prefix);
    },
    configureServer(server) {
      server.middlewares.use((req,res,next)=>{
        const pathname=new URL(req.url??'/','http://localhost').pathname;
        const directory = directories.find(({ prefix }) => pathname.startsWith(`/${prefix}/`));
        if (!directory || pathname.includes('..')) return next();
        try {
          const file = join(directory.dir, pathname.slice(directory.prefix.length + 2));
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
