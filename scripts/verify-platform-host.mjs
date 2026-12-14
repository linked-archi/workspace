// Run after building the workspace and the sibling platform JAR and la-gram Git CLI.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { CSP } from './serve.mjs';
import { inspectListedReview } from './review-inbox-checks.mjs';
import { checkPublishedReports, checkSeedReports } from './report-version-checks.mjs';
import { checkShopDiagramComparison, stageShopDiagramMove } from './review-diagram-checks.mjs';
import { checkImportInReview, checkImportedNames, importShopNames, importedNames } from './spreadsheet-import-checks.mjs';
import { checkShopDiagram, checkShopDiagramInReview, createShopDiagram, createdDiagram } from './view-creation-checks.mjs';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const platformRoot = resolve(workspaceRoot, '../linked-archi-platform');
const jar = resolve(process.env.PLATFORM_JAR ?? join(platformRoot, 'app/build/libs/linked-archi-app.jar'));
const cli = resolve(process.env.LA_GRAM_GIT_CLI ?? join(workspaceRoot, '../../modellers/la-gram/packages/la-gram-git/dist/la-gram-git.js'));
const java = process.env.JAVA ?? (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java') : 'java');
const run = promisify(execFile);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const roles = ['model', 'semantic', 'views', 'provenance'];
const tenantId = 'qualification';
const modelId = 'shop';
const tenantPath = `/api/v1/tenants/${tenantId}`;
const modelPath = `${tenantPath}/models/${modelId}`;
const modelIri = 'https://example.org/acme/shop/model';
const renamed = 'Payments browser qualification';
const contentTypes = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.js': 'text/javascript',
  '.json': 'application/json', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.trig': 'application/trig',
  '.ttl': 'text/turtle', '.wasm': 'application/wasm',
};

async function cliAssets() {
  let directory = dirname(await realpath(cli));
  for (let depth = 0; depth < 8; depth++) {
    const root = join(directory, 'assets');
    if (existsSync(join(root, 'core/core-onto.ttl'))) {
      const assets = new Map();
      async function walk(path) {
        for (const entry of await readdir(path, { withFileTypes: true })) {
          const file = join(path, entry.name);
          if (entry.isDirectory()) await walk(file);
          else {
            assert(entry.isFile(), `Unsupported asset entry ${relative(root, file)}`);
            assets.set(relative(root, file).split(sep).join('/'), await readFile(file));
          }
        }
      }
      await walk(root);
      const files = Object.fromEntries([...assets.keys()].sort().map(path => [path, sha256(assets.get(path))]));
      const manifestDigest = sha256(Object.entries(files).map(([path, digest]) => `${path}\t${digest}\n`).join(''));
      return { assets, files, manifestDigest };
    }
    directory = dirname(directory);
  }
  throw new Error('Could not locate the asset tree used by la-gram-git');
}

async function api(url, token, status, { method = 'GET', body } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000) });
  const content = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, status, `${method} ${new URL(url).pathname}: ${content.toString().slice(0, 400)}`);
  return response.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(content) : content;
}

function proxy(req, res, upstream) {
  const allowed = ['accept', 'authorization', 'content-type', 'content-length'];
  const headers = Object.fromEntries(allowed.filter(key => req.headers[key] !== undefined).map(key => [key, req.headers[key]]));
  const forwarded = request(new URL(req.url, upstream), { method: req.method, headers, timeout: 60_000 }, response => {
    res.writeHead(response.statusCode, {
      'Content-Type': response.headers['content-type'] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.pipe(res);
  });
  forwarded.on('timeout', () => forwarded.destroy(new Error('Platform request timed out')));
  forwarded.on('error', () => {
    if (res.headersSent) res.destroy();
    else res.writeHead(502).end('Editing service unavailable');
  });
  req.on('aborted', () => forwarded.destroy());
  req.pipe(forwarded);
}

async function startHost(upstream, { assets, files }) {
  const manifest = JSON.stringify({ files });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const path = decodeURIComponent(url.pathname);
      if (path.startsWith(`${modelPath}/`) && url.origin === 'http://127.0.0.1') {
        proxy(req, res, upstream);
        return;
      }
      if (req.method !== 'GET') return res.writeHead(405).end();
      let payload;
      const pinned = ['/pinned/assets/', '/dist/la-gram-session/assets/'].find(prefix => path.startsWith(prefix));
      if (pinned) payload = assets.get(path.slice(pinned.length));
      else if (path === '/platform-assets.json') payload = manifest;
      else if (path === '/host-test/platform.html' || path === '/host-test/platform.mjs' || path.startsWith('/dist/')) {
        const file = resolve(workspaceRoot, `.${path}`);
        if (path.startsWith('/dist/') && !file.startsWith(`${resolve(workspaceRoot, 'dist')}${sep}`)) {
          return res.writeHead(404).end();
        }
        payload = await readFile(file);
      }
      if (payload === undefined) return res.writeHead(404).end();
      const csp = path === '/dist/la-gram-session/index.html'
        ? CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'").replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
        : CSP;
      res.writeHead(200, {
        'Content-Type': contentTypes[extname(path)] ?? 'application/octet-stream',
        'Content-Security-Policy': csp,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      }).end(payload);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error.message);
      res.writeHead(404).end();
    }
  });
  await new Promise((ok, error) => server.once('error', error).listen(0, '127.0.0.1', ok));
  return server;
}

function startPlatform(config) {
  const child = spawn(java, ['-cp', jar, 'org.linkedarchi.platform.editing.EditingPlatformApp', config], {
    cwd: platformRoot, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = new Promise(done => {
    child.once('error', done);
    child.once('close', done);
  });
  let timer;
  const listening = new Promise((ok, error) => {
    timer = setTimeout(() => error(new Error('Platform service did not start')), 45_000);
    const receive = data => {
      output = (output + data).slice(-16_000);
      const match = output.match(/editing backend listening at (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) ok(match[1]);
    };
    child.stdout.on('data', receive);
    child.stderr.on('data', receive);
    child.once('error', error);
    child.once('close', code => error(new Error(`Platform service exited with status ${code}`)));
  }).finally(() => clearTimeout(timer));
  return {
    listening, output: () => output,
    async stop() {
      child.kill('SIGTERM');
      const kill = setTimeout(() => child.kill('SIGKILL'), 8_000);
      try { await exited; } finally { clearTimeout(kill); }
    },
  };
}

function rdf4j() {
  const project = `la-w05-${randomUUID().slice(0, 8)}`;
  async function compose(...args) {
    return run('docker', ['compose', '--env-file', 'config/runtime.env', '--project-name', project, ...args], {
      cwd: platformRoot, env: { ...process.env, RDF4J_PORT: '0' }, timeout: 220_000,
    });
  }
  return {
    async start() {
      await compose('up', '-d', '--wait', '--wait-timeout', '180', 'rdf4j');
      const { stdout } = await compose('port', 'rdf4j', '8080');
      const port = stdout.trim().split(':').at(-1);
      assert.match(port, /^[0-9]+$/);
      return { rdf4jServer: `http://127.0.0.1:${port}/rdf4j-server`, rdf4jRepository: 'linked-archi' };
    },
    stop: () => compose('down', '--volumes'),
  };
}

async function openWorkspace(browser, origin, access, token, version) {
  const page = await browser.newPage();
  page.setDefaultTimeout(20_000);
  const problems = [];
  const pinnedFiles = new Set();
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') problems.push(`${message.location().url}: ${message.text()}`);
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.ok() && url.origin === origin && url.pathname.startsWith('/pinned/assets/')) pinnedFiles.add(url.pathname);
  });
  await page.addInitScript(config => {
    if (window === window.top) globalThis.__platformHostConfig = config;
  }, { access, token, tenantId, modelId, version });
  await page.goto(`${origin}/host-test/platform.html`);
  await page.waitForFunction(() => /la-ready|la-error/.test(document.getElementById('log')?.textContent ?? ''));
  const events = await page.locator('#log').textContent();
  assert.match(events, /la-ready/, [events, ...problems].join('\n'));
  assert(pinnedFiles.has('/pinned/assets/core/core-onto.ttl'), 'The workspace did not load the pinned core ontology');
  const workspace = page.locator('#workspace');
  await workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  return { page, workspace, problems, grid: workspace.getByRole('grid', { name: 'Inventory', exact: true }) };
}

async function fromClick(page, url, method, status, button) {
  const [response] = await Promise.all([
    page.waitForResponse(item => new URL(item.url()).pathname === url && item.request().method() === method),
    button.click(),
  ]);
  const body = await response.json();
  assert.equal(response.status(), status, JSON.stringify(body));
  return body;
}

function name(actor, label) {
  return actor.grid.getByRole('link', { name: label, exact: true });
}

async function rename(actor, before, after) {
  await name(actor, before).press('F2');
  const field = actor.workspace.getByRole('dialog', { name: 'Edit Name', exact: true });
  await field.getByRole('textbox', { name: 'Name', exact: true }).fill(after);
  await field.getByRole('button', { name: 'Apply', exact: true }).click();
  await name(actor, after).waitFor();
}

async function exercise(browser, origin, upstream, tokens, seed, assetBundle) {
  const upstreamModel = `${upstream}${modelPath}`;
  const initialManifest = await api(`${upstreamModel}/versions/${seed.headVersion}`, tokens.reader, 200);
  const initialRdf = await api(`${upstreamModel}/versions/${seed.headVersion}/rdf`, tokens.reader, 200);
  assert.deepEqual(initialManifest.assetBundle, assetBundle);
  assert.equal(sha256(initialRdf), initialManifest.sha256);
  const independent = await api(`${upstreamModel}/branches`, tokens.editor, 201, {
    method: 'POST', body: { name: 'independent', fromVersion: seed.headVersion },
  });
  const editor = await openWorkspace(browser, origin, 'propose', tokens.editor);
  const reader = await openWorkspace(browser, origin, 'read', tokens.reader);
  const curator = await openWorkspace(browser, origin, 'publish', tokens.curator);
  for (const actor of [editor, reader, curator]) await name(actor, 'Payments').waitFor();
  assert.equal(await reader.workspace.getByRole('button', { name: 'Submit for review', exact: true }).count(), 0);

  const readerBranch = reader.workspace.getByRole('combobox', { name: 'Branch', exact: true });
  await readerBranch.selectOption({ label: 'independent' });
  await name(reader, 'Payments').waitFor();
  await readerBranch.selectOption({ label: 'main' });
  await name(reader, 'Payments').waitFor();

  await rename(editor, 'Payments', renamed);
  // A reviewed spreadsheet import and a diagram made from Inventory rows are part of the same change set
  // (Req 6.6, 13.3).
  await importShopNames(editor.workspace);
  const created = await createShopDiagram(editor.workspace);
  const positions = await stageShopDiagramMove(editor.workspace);
  await editor.workspace.getByRole('link', { name: /^Review\b/ }).click();
  const branchPath = `${modelPath}/branches/${seed.id}`;
  const title = 'Update Payments and reposition Online ordering';
  await editor.workspace.getByRole('textbox', { name: 'Review title', exact: true }).fill(title);
  const review = await fromClick(editor.page, `${branchPath}/change-sets`, 'POST', 201,
    editor.workspace.getByRole('button', { name: 'Submit for review', exact: true }));
  assert.equal(review.authorId, 'editor');
  assert.equal(review.baseVersion, seed.headVersion);
  assert.equal(review.state, 'ready', JSON.stringify(review));
  const afterEdit = await api(`${upstream}${branchPath}`, tokens.reader, 200);
  assert.equal(afterEdit.headVersion, seed.headVersion, 'Submitting an edit advanced the published head');
  const reviewPath = `${modelPath}/reviews/${review.id}`;
  const candidate = await api(`${upstream}${reviewPath}/rdf`, tokens.curator, 200);
  assert.equal(sha256(candidate), review.candidateSha256);
  for (const literal of [renamed, createdDiagram.name, ...Object.values(importedNames)]) {
    assert(candidate.includes(Buffer.from(`"${literal}"`)), `The candidate holds ${literal}`);
  }

  await curator.workspace.getByRole('link', { name: /^Review\b/ }).click();
  const loaded = await inspectListedReview(curator, reviewPath, review.id, title);
  assert.equal(loaded.id, review.id);
  await curator.workspace.getByRole('heading', { name: 'Ready to publish', exact: true }).waitFor();
  await curator.workspace.getByText(review.candidateSha256, { exact: true }).waitFor();
  await curator.workspace.getByRole('heading', { name: 'Changes by element', exact: true }).waitFor();
  const paymentChange = curator.workspace.locator('.law-review-change').filter({
    has: curator.page.getByRole('heading', { name: renamed, exact: true }),
  });
  const nameChange = paymentChange.getByRole('row').filter({
    has: curator.page.getByRole('rowheader', { name: 'Name (en)', exact: true }),
  });
  await nameChange.waitFor();
  assert.deepEqual(await nameChange.getByRole('cell').allTextContents(), ['“Payments”', `“${renamed}”`]);
  const statements = curator.workspace.locator('summary').filter({ hasText: /^RDF statements$/ });
  assert.ok(await statements.count());
  assert.ok(await statements.evaluateAll(items => items.every(summary => !summary.parentElement.open)),
    'The curator must be able to inspect the proposed values while the RDF is collapsed');
  await checkShopDiagramComparison(curator.workspace, positions);
  await checkImportInReview(curator.workspace);
  await checkShopDiagramInReview(curator.workspace);
  const published = await fromClick(curator.page, `${reviewPath}/publish`, 'POST', 201,
    curator.workspace.getByRole('button', { name: 'Publish', exact: true }));
  assert.deepEqual(published.parents, [seed.headVersion]);
  assert.deepEqual(published.assetBundle, assetBundle);
  assert.deepEqual(published.graphs, initialManifest.graphs);
  assert.equal(published.sha256, review.candidateSha256);
  assert.equal((await api(`${upstream}${branchPath}`, tokens.reader, 200)).headVersion, published.id);
  assert.deepEqual(await api(`${upstreamModel}/versions/${published.id}/rdf`, tokens.reader, 200), candidate);
  assert.deepEqual(await api(`${upstreamModel}/versions/${seed.headVersion}/rdf`, tokens.reader, 200), initialRdf);
  assert.equal((await api(`${upstreamModel}/branches/${independent.id}`, tokens.reader, 200)).headVersion, seed.headVersion);

  // The reader still has the seed open: its reports answer from that version, not from the new head (Req 12.2).
  await checkSeedReports(reader.workspace);
  // A host that signs in with a bearer token is offered neither the shared definitions nor sharing (Req 12.15).
  assert.equal(await reader.workspace.getByRole('region', { name: 'Shared reports', exact: true }).count(), 0);
  assert.equal(await reader.workspace.getByRole('button', { name: 'Share report', exact: true }).count(), 0);
  await reader.workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await reader.workspace.getByRole('button', { name: 'Refresh version', exact: true }).click();
  await name(reader, renamed).waitFor();
  // After the refresh the imported names, the new diagram and the reports come from the published version.
  await checkImportedNames(reader.workspace);
  await checkShopDiagram(reader.workspace, created);
  await checkPublishedReports(reader.workspace, renamed);
  const reloaded = await openWorkspace(browser, origin, 'read', tokens.reader);
  await name(reloaded, renamed).waitFor();
  const historical = await openWorkspace(browser, origin, 'propose', tokens.editor, seed.headVersion);
  await name(historical, 'Payments').waitFor();
  await name(historical, 'Payments').press('F2');
  assert.equal(await historical.workspace.getByRole('dialog', { name: 'Edit Name', exact: true }).count(), 0);

  await editor.workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await name(editor, 'Payments').waitFor();
  const staleName = 'Unpublished web shop edit';
  await rename(editor, 'Web shop', staleName);
  await editor.workspace.getByRole('link', { name: /^Review\b/ }).click();
  const stale = await fromClick(editor.page, `${branchPath}/change-sets`, 'POST', 409,
    editor.workspace.getByRole('button', { name: 'Submit for review', exact: true }));
  assert.equal(stale.code, 'head_changed');
  await editor.workspace.getByRole('alert').filter({ hasText: 'The draft is still open.' }).waitFor();
  await editor.workspace.getByRole('link', { name: 'Inventory', exact: true }).click();
  await name(editor, staleName).waitFor();
  assert(await editor.workspace.getByRole('button', { name: 'Refresh version', exact: true }).isDisabled());
  assert.equal((await api(`${upstream}${branchPath}`, tokens.reader, 200)).headVersion, published.id);
  for (const actor of [editor, reader, curator, reloaded, historical]) {
    const problems = actor === editor ? actor.problems.filter(problem =>
      !(problem.startsWith(`${origin}${branchPath}/change-sets: `) && problem.includes('status of 409'))) : actor.problems;
    assert.deepEqual(problems, [], 'Browser errors');
    await actor.page.close();
  }
}

async function qualify(backend, browser, assetTree, fixture) {
  const folder = await mkdtemp(join(tmpdir(), 'la-w05-'));
  const store = backend === 'rdf4j' ? rdf4j() : undefined;
  let host;
  let platform;
  try {
    const grants = { fixture: ['provision'], editor: ['edit'], curator: ['publish'], reader: [] };
    const tokens = Object.fromEntries(Object.keys(grants).map(actor => [actor, randomBytes(32).toString('base64url')]));
    const config = join(folder, 'server.json');
    await writeFile(config, JSON.stringify({
      backend, port: 0, gitRoot: join(folder, 'models'), laGramGitCli: cli,
      ...(store ? await store.start() : {}),
      principals: Object.entries(grants).map(([id, privileges]) => ({
        id, tenantId, privileges, read: roles, write: privileges.includes('edit') || privileges.includes('publish') ? roles : [],
        tokenSha256: sha256(tokens[id]),
      })),
    }), { mode: 0o600 });
    platform = startPlatform(config);
    const upstream = await platform.listening;
    const assetBundle = await api(`${upstream}${tenantPath}/editing/asset-bundle`, tokens.fixture, 200);
    assert.equal(assetBundle.sha256, assetTree.manifestDigest, 'La-gram assets differ from the platform bundle');
    const seeded = await api(`${upstream}${tenantPath}/editing/models`, tokens.fixture, 201, {
      method: 'POST', body: { modelId, modelIri, trig: fixture, sha256: sha256(fixture), assetBundle },
    });
    host = await startHost(upstream, assetTree);
    const origin = `http://127.0.0.1:${host.address().port}`;
    await exercise(browser, origin, upstream, tokens, seeded.main, assetBundle);
    console.log(`PASS ${backend} workspace browser property, import and diagram review, publication, version reload, reports per version and stale draft retention (${assetBundle.sha256})`);
  } catch (error) {
    if (platform) console.error(platform.output());
    throw error;
  } finally {
    if (host) {
      host.closeAllConnections();
      await new Promise(done => host.close(done));
    }
    try { await platform?.stop(); } finally {
      try { await store?.stop(); } finally { await rm(folder, { recursive: true, force: true }); }
    }
  }
}

const backend = process.argv[2]?.match(/^--backend=(git|rdf4j|both)$/)?.[1] ?? (process.argv.length === 2 ? 'git' : null);
assert(backend && process.argv.length <= 3, 'Usage: node scripts/verify-platform-host.mjs [--backend=git|rdf4j|both]');
assert(existsSync(jar), 'Build the platform JAR (:app:shadowJar) or set PLATFORM_JAR');
assert(existsSync(join(workspaceRoot, 'dist/la-workspace.js')), 'Build the workspace first');
const fixture = await readFile(join(platformRoot, 'contracts/qualification/branch-interop/shop.trig'), 'utf8');
const assetTree = await cliAssets();
const systemChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.BROWSER_EXECUTABLE ?? (existsSync(systemChrome) ? systemChrome : undefined);
const browser = await chromium.launch({ headless: true, executablePath });
try {
  for (const candidate of backend === 'both' ? ['git', 'rdf4j'] : [backend]) {
    await qualify(candidate, browser, assetTree, fixture);
  }
} finally {
  await browser.close();
}
