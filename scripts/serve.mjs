// A static file server for the host test page. It sends the Content Security Policy a strict host
// would send, so the page shows the workspace running without inline scripts or styles, and without
// eval (Req 1.7).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

// Two pages are framed, each by the workspace's own page. The la-gram workbench page uses its own existing styles.
const EDITOR_CSP = CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'")
  .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'");

// The Metamodel Studio's page needs no inline style and no WebAssembly, and loads nothing but its own files (PD-21).
export const STUDIO_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ');

/** The policy a page is served with: the workspace's, or the one of a page the workspace frames. */
export function policyFor(pathname) {
  if (pathname.endsWith('/la-gram-session/index.html')) return EDITOR_CSP;
  if (pathname.endsWith('/metamodel-studio/index.html')) return STUDIO_CSP;
  return CSP;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.ttl': 'text/turtle; charset=utf-8',
  '.trig': 'application/trig; charset=utf-8',
};

export function start(port = Number(process.env.PORT ?? 5186), host = '127.0.0.1', generatedAssets = new Map()) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const asset = generatedAssets.get(url.pathname);
      if (asset !== undefined) {
        res.writeHead(200, {
          'Content-Type': TYPES['.ttl'],
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        }).end(asset);
        return;
      }
      let path = normalize(join(root, decodeURIComponent(url.pathname)));
      if (!path.startsWith(root)) {
        res.writeHead(403).end();
        return;
      }
      const info = await stat(path).catch(() => null);
      if (info?.isDirectory()) {
        if (!url.pathname.endsWith('/')) {
          res.writeHead(301, { Location: `${url.pathname}/${url.search}` }).end();
          return;
        }
        path = join(path, 'index.html');
      }
      const body = await readFile(path);
      res.writeHead(200, {
        'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
        'Content-Security-Policy': policyFor(url.pathname),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });
  return new Promise(resolve => server.listen(port, host, () => resolve(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = await start();
  const { address, port } = server.address();
  console.log(`Host test page: http://${address}:${port}/host-test/  (run npm run build first)`);
}
