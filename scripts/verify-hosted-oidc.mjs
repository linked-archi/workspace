// The platform's hosted qualification fixture provides the signed issuer, PostgreSQL and both editing stores.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataFactory, Parser, Writer } from 'n3';
import { chromium } from 'playwright';
import { CSP } from './serve.mjs';
import { inspectListedReview } from './review-inbox-checks.mjs';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const hostPath = '/host-test/platform.html';
const sessionPath = '/api/v1/session';
const shop = 'https://example.org/acme/shop/';
const prefLabel = 'http://www.w3.org/2004/02/skos/core#prefLabel';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const contentTypes = {
  '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.mjs': 'text/javascript', '.svg': 'image/svg+xml',
  '.ttl': 'text/turtle', '.wasm': 'application/wasm',
};

async function pinnedKernelAssets() {
  const root = join(dirname(require.resolve('@linked.archi/kernel/package.json')), 'assets');
  const paths = new Map();
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else {
        assert(entry.isFile(), 'Pinned kernel assets must be regular files');
        paths.set(relative(root, path).split(sep).join('/'), path);
      }
    }
  }
  await walk(root);
  const files = {};
  for (const name of [...paths.keys()].sort()) files[name] = sha256(await readFile(paths.get(name)));
  const digest = sha256(Object.entries(files).map(([name, hash]) => `${name}\t${hash}\n`).join(''));
  return { paths, files, digest };
}

async function serveWorkspace(context, config, assets) {
  const pinnedPrefix = new URL('assets/', config.baseUrl + config.assetBase).pathname;
  const staticFile = url => url.origin === config.baseUrl && (
    url.pathname === '/host-test/platform.mjs' || url.pathname.startsWith('/dist/') ||
    url.pathname.startsWith(pinnedPrefix) || url.pathname === config.assetManifestUrl);
  await context.route(staticFile, async route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const headers = {
      'Content-Type': contentTypes[extname(path)] ?? 'application/octet-stream',
      'Content-Security-Policy': CSP,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (path === config.assetManifestUrl) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify({ files: assets.files }) });
      return;
    }
    const file = path.startsWith(pinnedPrefix)
      ? assets.paths.get(path.slice(pinnedPrefix.length))
      : resolve(workspaceRoot, `.${path}`);
    const dist = resolve(workspaceRoot, 'dist') + sep;
    if (!file || (path.startsWith('/dist/') && !file.startsWith(dist))) {
      await route.fulfill({ status: 404 });
      return;
    }
    await route.fulfill({ status: 200, headers, path: file });
  });
  return pinnedPrefix;
}

async function openWorkspace(browser, config, assets, modelId, subject, expectedError) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const pinnedPrefix = await serveWorkspace(context, config, assets);
  await context.addInitScript(host => {
    if (window === window.top && location.origin === host.origin && location.pathname === host.path) {
      globalThis.__platformHostConfig = host.workspaceConfig;
    }
  }, {
    origin: config.baseUrl, path: hostPath,
    workspaceConfig: {
      tenantId: config.tenantId, modelId, authentication: 'session',
      assetBase: config.assetBase, assetManifestUrl: config.assetManifestUrl,
    },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const problems = [];
  const successfulPaths = new Set();
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') problems.push({ url: message.location().url, message: message.text() });
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.ok() && url.origin === config.baseUrl) successfulPaths.add(url.pathname);
  });
  const selected = await fetch(config.issuerControlUrl, {
    method: 'POST', headers: { Authorization: `Bearer ${config.issuerControlSecret}` }, body: subject,
    signal: AbortSignal.timeout(10_000), redirect: 'error',
  });
  assert.equal(selected.status, 204, `Select synthetic OIDC subject ${subject}`);
  const landing = await page.goto(config.baseUrl + '/oauth2/authorization/platform');
  assert.equal(landing?.status(), 200);
  assert.equal(page.url(), config.baseUrl + hostPath, 'The OIDC callback did not return to the Workspace host');
  assert((await context.cookies(config.baseUrl)).some(cookie => cookie.name === 'JSESSIONID' && cookie.httpOnly),
    'OIDC did not establish an HTTP-only session cookie');
  const sessionResponse = await context.request.get(config.baseUrl + sessionPath);
  assert.equal(sessionResponse.status(), 200);
  const session = await sessionResponse.json();
  assert.equal(session.subject, subject);
  assert(session.issuer && session.csrfHeader && session.csrfToken, 'The hosted session lacks its CSRF challenge');

  const modelPath = `/api/v1/tenants/${config.tenantId}/models/${modelId}`;
  await page.waitForFunction(() => /la-ready|la-error/.test(document.getElementById('log')?.textContent ?? ''));
  const events = await page.locator('#log').textContent();
  const workspace = page.locator('#workspace');
  const inventory = workspace.getByRole('link', { name: 'Inventory', exact: true });
  const review = workspace.getByRole('link', { name: /^Review\b/ });
  const grid = workspace.getByRole('grid', { name: 'Inventory', exact: true });
  const actor = { context, page, problems, session, workspace, inventory, review, grid, modelPath };
  if (expectedError) {
    assert.match(events, /la-error/);
    assert.doesNotMatch(events, /la-ready/);
    assert(events.includes(expectedError), events);
    assert.equal(await grid.count(), 0, 'Workspace must not mount a projected model without the model graph');
    return actor;
  }
  assert.match(events, /la-ready/, [events, ...problems].join('\n'));
  assert(successfulPaths.has(`${modelPath}/editing-access`), 'Workspace did not ask the server for editing permissions');
  assert(successfulPaths.has(`${pinnedPrefix}core/core-onto.ttl`), 'Workspace did not load the pinned core ontology');
  await inventory.click();
  await grid.getByRole('link', { name: 'Payments', exact: true }).waitFor();
  return actor;
}

async function api(actor, base, path, status = 200, accept) {
  const response = await actor.context.request.get(base + path, { maxRedirects: 0, ...(accept && { headers: { Accept: accept } }) });
  assert.equal(response.status(), status, `GET ${path}`);
  return response.headers()['content-type']?.startsWith('application/json') ? response.json() : response.body();
}

async function post(actor, base, path, data, status = 201) {
  const response = await actor.context.request.post(base + path, {
    data, maxRedirects: 0, headers: { [actor.session.csrfHeader]: actor.session.csrfToken },
  });
  const body = await response.json();
  assert.equal(response.status(), status, `POST ${path}: ${JSON.stringify(body)}`);
  return body;
}

async function clickApi(actor, button, path, method, status, checkRequest) {
  const [response] = await Promise.all([
    actor.page.waitForResponse(item => new URL(item.url()).pathname === path && item.request().method() === method),
    button.click(),
  ]);
  const body = await response.json();
  assert.equal(response.status(), status, `${method} ${path}: ${JSON.stringify(body)}`);
  const headers = await response.request().allHeaders();
  assert.equal(headers.authorization, undefined, 'The browser must authenticate with its OIDC session');
  if (method === 'POST' || method === 'PATCH') {
    assert(headers[actor.session.csrfHeader.toLowerCase()], `${method} ${path} did not send the session CSRF header`);
    assert.match(headers.cookie ?? '', /(?:^|;\s*)JSESSIONID=/, 'The browser write did not include its session cookie');
  }
  if (checkRequest) checkRequest(response.request().postDataJSON());
  return body;
}

function name(actor, label) {
  return actor.grid.getByRole('link', { name: label, exact: true });
}

function button(actor, label) {
  return actor.workspace.getByRole('button', { name: label, exact: true });
}

async function rename(actor, before, after) {
  await name(actor, before).press('F2');
  const field = actor.workspace.getByRole('dialog', { name: 'Edit Name', exact: true });
  await field.getByRole('textbox', { name: 'Name', exact: true }).fill(after);
  await field.getByRole('button', { name: 'Apply', exact: true }).click();
  await name(actor, after).waitFor();
}

function parseTriG(bytes) {
  return new Parser({ format: 'TriG' }).parse(bytes.toString('utf8'));
}

function quadKeys(statements) {
  const writer = new Writer({ format: 'N-Quads' });
  return statements.map(statement => writer.quadsToString([statement])).sort();
}

async function assertScope(actor, base, versionPath, roles, fullManifest, fullRdf) {
  const manifest = await api(actor, base, versionPath);
  assert.equal(manifest.complete, false);
  assert.equal(manifest.id, fullManifest.id);
  assert.equal(manifest.modelIri, fullManifest.modelIri);
  assert.deepEqual(manifest.assetBundle, fullManifest.assetBundle);
  assert.deepEqual(manifest.graphs, fullManifest.graphs.filter(graph => roles.includes(graph.role)));
  assert.deepEqual(manifest.graphs.map(graph => graph.role).sort(), [...roles].sort());
  const rdf = await api(actor, base, `${versionPath}/rdf`, 200, 'application/trig');
  assert.equal(sha256(rdf), manifest.sha256);
  assert.notEqual(manifest.sha256, fullManifest.sha256);
  const graphs = new Set(manifest.graphs.map(graph => graph.iri));
  const projected = parseTriG(rdf);
  assert.deepEqual(new Set(projected.map(quad => quad.graph.value)), graphs);
  assert.deepEqual(quadKeys(projected), quadKeys(parseTriG(fullRdf).filter(quad => graphs.has(quad.graph.value))),
    'The hosted snapshot retains exactly the RDF statements within the granted graph scope');
  await api(actor, base, `${versionPath}/turtle`, 403, 'text/turtle');
  await api(actor, base, `${versionPath}/storage-manifest`, 403);
}

function labelChanges(quads, labels) {
  const removed = [];
  const added = [];
  for (const [id, label] of Object.entries(labels)) {
    const matches = quads.filter(quad => quad.subject.value === shop + id &&
      quad.predicate.value === prefLabel && quad.object.termType === 'Literal' && quad.object.language === 'en');
    assert.equal(matches.length, 1, `English label on ${id}`);
    const before = matches[0];
    removed.push(before);
    added.push(DataFactory.quad(before.subject, before.predicate, DataFactory.literal(label, 'en'), before.graph));
  }
  return { removed, added };
}

function applyLabels(quads, labels) {
  const { removed, added } = labelChanges(quads, labels);
  const removedQuads = new Set(removed);
  return quads.filter(quad => !removedQuads.has(quad)).concat(added);
}

async function trigPart(quads) {
  const writer = new Writer({ format: 'TriG' });
  writer.addQuads(quads);
  const trig = await new Promise((resolve, reject) => {
    writer.end((error, result) => error ? reject(error) : resolve(result));
  });
  return { trig, sha256: sha256(trig) };
}

async function submitAndPublish(editor, curator, base, branch, version, { removed, added }) {
  const model = editor.modelPath;
  const review = await post(editor, base, `${model}/branches/${branch}/change-sets`, {
    baseVersion: version, origin: 'workspace', removed: await trigPart(removed), added: await trigPart(added),
  });
  assert.equal(review.state, 'ready');
  return post(curator, base, `${model}/reviews/${review.id}/publish`, {
    expectedHeadVersion: version, candidateSha256: review.candidateSha256,
  });
}

async function publishBranch(editor, curator, base, version, branchName, changes) {
  const branch = await post(editor, base, `${editor.modelPath}/branches`, { name: branchName, fromVersion: version });
  const published = await submitAndPublish(editor, curator, base, branch.id, version, changes);
  return { id: branch.id, version: published.id };
}

async function switchToBranch(actor, branchId, expectedLabel) {
  await actor.inventory.click();
  await button(actor, 'Refresh version').click();
  const picker = actor.workspace.getByRole('combobox', { name: 'Branch', exact: true });
  await picker.locator(`option[value="${branchId}"]`).waitFor({ state: 'attached' });
  await picker.selectOption(branchId);
  await name(actor, expectedLabel).waitFor();
}

function resolutionRequest(preview, target, source, side) {
  return {
    expectedHeadVersion: target.version, expectedSourceHeadVersion: source.version,
    choices: preview.resolution.groups.map(group => ({ id: group.id, side })),
  };
}

async function chooseConflict(editor, curator, viewer, base, target, source, side) {
  const model = editor.modelPath;
  await editor.workspace.getByRole('combobox', { name: 'Merge source', exact: true }).selectOption(source.id);
  const preview = await clickApi(editor, button(editor, 'Preview merge'), `${model}/branches/${target.id}/merges`, 'POST', 201);
  assert.equal(preview.state, 'conflicted');
  assert.equal(preview.targetVersion, target.version);
  assert.equal(preview.sourceVersion, source.version);
  assert.equal(preview.resolution.sourceBranchId, source.id);
  assert.equal(preview.resolution.sourceHeadVersion, source.version);
  assert(preview.resolution.groups.length > 0);
  const unresolved = `${model}/reviews/${preview.id}`;
  const refused = await post(curator, base, `${unresolved}/publish`, {
    expectedHeadVersion: target.version, candidateSha256: '0'.repeat(64),
  }, 409);
  assert.equal(refused.code, 'merge_conflict');
  assert.equal((await api(viewer, base, `${model}/branches/${target.id}`)).headVersion, target.version);
  assert.equal((await api(viewer, base, `${model}/branches/${source.id}`)).headVersion, source.version);

  const stage = button(editor, 'Stage resolution for review');
  await stage.waitFor();
  assert(await stage.isDisabled());
  const label = side === 'target' ? 'Keep target changes' : 'Use source changes';
  const radios = editor.workspace.getByRole('radio', { name: label, exact: true });
  assert.equal(await radios.count(), preview.resolution.groups.length);
  for (const radio of await radios.all()) await radio.check();
  const request = resolutionRequest(preview, target, source, side);
  const ready = await clickApi(editor, stage, `${unresolved}/resolve`, 'POST', 201, body => {
    assert.deepEqual({ ...body, choices: body.choices.sort((a, b) => a.id.localeCompare(b.id)) },
      { ...request, choices: [...request.choices].sort((a, b) => a.id.localeCompare(b.id)) });
  });
  await editor.workspace.getByRole('heading', { name: 'Ready to publish', exact: true }).waitFor();
  assert.equal(ready.state, 'ready');
  assert.equal(ready.resolvedFrom, preview.id);
  assert.notEqual(ready.id, preview.id);
  assert.equal(ready.targetVersion, target.version);
  assert.equal(ready.sourceVersion, source.version);
  assert.equal((await api(viewer, base, `${model}/branches/${target.id}`)).headVersion, target.version);
  assert.equal((await api(viewer, base, `${model}/branches/${source.id}`)).headVersion, source.version);
  const rdf = await api(curator, base, `${model}/reviews/${ready.id}/rdf`, 200, 'application/trig');
  assert.equal(sha256(rdf), ready.candidateSha256);
  return { ready, request, unresolved, rdf };
}

async function qualifyMerge(editor, curator, viewer, base, mainVersion, mainRdf) {
  const original = parseTriG(mainRdf);
  const model = editor.modelPath;
  const targetLabel = 'Target Payments';
  const sourceLabel = 'Source Payments';
  const targetOnly = { 'web-shop': 'Target Web shop' };
  const sourceOnly = { hosting: 'Source Hosting' };
  const target = await publishBranch(editor, curator, base, mainVersion.id, 'conflict-target',
    labelChanges(original, { payments: targetLabel, ...targetOnly }));
  const source = await publishBranch(editor, curator, base, mainVersion.id, 'conflict-source',
    labelChanges(original, { payments: sourceLabel, ...sourceOnly }));

  await editor.review.click();
  await button(editor, 'Discard draft').click();
  await switchToBranch(editor, target.id, targetLabel);
  await editor.review.click();
  const keepTarget = await chooseConflict(editor, curator, viewer, base, target, source, 'target');
  const takeSource = await chooseConflict(editor, curator, viewer, base, target, source, 'source');
  for (const [candidate, expectedLabel] of [[keepTarget, targetLabel], [takeSource, sourceLabel]]) {
    assert.deepEqual(quadKeys(parseTriG(candidate.rdf)),
      quadKeys(applyLabels(original, { payments: expectedLabel, ...targetOnly, ...sourceOnly })),
      'Resolution preserves every other quad, both clean changes, and the original graph assignments');
  }

  await switchToBranch(curator, target.id, targetLabel);
  await curator.review.click();
  const resolvedReview = `${model}/reviews/${takeSource.ready.id}`;
  await inspectListedReview(curator, resolvedReview, takeSource.ready.id);
  await curator.workspace.getByText(takeSource.ready.candidateSha256, { exact: true }).waitFor();
  const merged = await clickApi(curator, button(curator, 'Publish'), `${resolvedReview}/publish`, 'POST', 201);
  assert.deepEqual(merged.parents, [target.version, source.version]);
  assert.deepEqual(merged.assetBundle, mainVersion.assetBundle);
  assert.deepEqual(merged.graphs, mainVersion.graphs);
  assert.equal(merged.sha256, takeSource.ready.candidateSha256);
  assert.deepEqual(await api(viewer, base, `${model}/versions/${merged.id}/rdf`, 200, 'application/trig'), takeSource.rdf);
  assert.equal((await api(viewer, base, `${model}/branches/${target.id}`)).headVersion, merged.id);
  assert.equal((await api(viewer, base, `${model}/branches/${source.id}`)).headVersion, source.version);
  assert.equal((await post(editor, base, `${keepTarget.unresolved}/resolve`, keepTarget.request, 409)).code, 'head_changed');
  assert.equal((await post(curator, base, `${model}/reviews/${keepTarget.ready.id}/publish`, {
    expectedHeadVersion: target.version, candidateSha256: keepTarget.ready.candidateSha256,
  }, 409)).code, 'head_changed');
  return {
    reviewId: takeSource.ready.id, versionId: merged.id, targetBranch: target.id, targetVersion: target.version,
    sourceBranch: source.id, sourceVersion: source.version, sha256: merged.sha256,
  };
}

async function qualifyDeleteEdit(editor, curator, viewer, base, mainVersion, mainRdf) {
  const original = parseTriG(mainRdf);
  const model = editor.modelPath;
  const catalog = shop + 'view-who-is-who';
  const deletedQuads = original.filter(quad => quad.subject.value === catalog || quad.object.value === catalog);
  const survivingQuads = original.filter(quad => !deletedQuads.includes(quad));
  const renameCatalog = { 'view-who-is-who': 'Shop participants' };
  assert(deletedQuads.length > 1, 'The fixture deletes the catalog and its memberships');
  const target = await publishBranch(editor, curator, base, mainVersion.id, 'delete-conflict-target',
    { removed: deletedQuads, added: [] });
  const source = await publishBranch(editor, curator, base, mainVersion.id, 'delete-conflict-source',
    labelChanges(original, renameCatalog));
  const mergePath = `${model}/branches/${target.id}/merges`;
  const previewBody = { sourceBranchId: source.id, sourceVersion: source.version, expectedHeadVersion: target.version };
  const staged = {};
  for (const [actor, side, expected] of [
    [curator, 'target', survivingQuads], [editor, 'source', applyLabels(original, renameCatalog)],
  ]) {
    const preview = await post(actor, base, mergePath, previewBody);
    assert.equal(preview.state, 'conflicted');
    assert(preview.conflicts.some(conflict => conflict.kind === 'deleted' && conflict.subject === catalog),
      'The catalog deletion and rename belong to the same graph-aware conflict');
    const resolvePath = `${model}/reviews/${preview.id}/resolve`;
    const request = resolutionRequest(preview, target, source, side);
    const resolved = await post(actor, base, resolvePath, request);
    assert.equal(resolved.state, 'ready');
    assert.equal(resolved.resolvedFrom, preview.id);
    const resolvedPath = `${model}/reviews/${resolved.id}`;
    const candidate = await api(curator, base, `${resolvedPath}/rdf`, 200, 'application/trig');
    assert.equal(sha256(candidate), resolved.candidateSha256);
    assert.deepEqual(quadKeys(parseTriG(candidate)), quadKeys(expected), `Delete/edit ${side} candidate`);
    staged[side] = {
      resolvePath, request, publishPath: `${resolvedPath}/publish`,
      publication: { expectedHeadVersion: target.version, candidateSha256: resolved.candidateSha256 },
    };
  }
  const forbidden = await post(curator, base, staged.target.publishPath, staged.target.publication, 403);
  assert.equal(forbidden.code, 'review_policy', 'The curator must have a different publisher for their own resolution');

  const moveSource = await submitAndPublish(editor, curator, base, source.id, source.version,
    labelChanges(applyLabels(original, renameCatalog), { 'place-order': 'Place revised order' }));
  assert.equal((await api(viewer, base, `${model}/branches/${source.id}`)).headVersion, moveSource.id);
  assert.equal((await post(editor, base, staged.source.resolvePath, staged.source.request, 409)).code, 'head_changed');
  assert.equal((await post(curator, base, staged.source.publishPath, staged.source.publication, 409)).code, 'head_changed');
  assert.equal((await api(viewer, base, `${model}/branches/${target.id}`)).headVersion, target.version);
}

async function assertScopedWorkspace(actor) {
  await actor.workspace.getByText('Graph-scoped model', { exact: true }).waitFor();
  await actor.workspace.getByText('Read only', { exact: true }).waitFor();
  await name(actor, 'Payments').press('F2');
  assert.equal(await actor.workspace.getByRole('dialog', { name: 'Edit Name' }).count(), 0);
  assert.equal(await button(actor, 'Validate').count(), 0);
  await name(actor, 'Payments').click();
  await actor.workspace.getByRole('heading', { name: 'Payments', exact: true }).waitFor();
  await actor.workspace.getByText('Additional source details require access to the provenance graph.', { exact: true }).waitFor();
  await actor.workspace.getByRole('link', { name: 'RDF', exact: true }).click();
  assert.match(await actor.workspace.locator('.law-fact-rdf').textContent(), /"Payments"@en/);
  await actor.workspace.getByRole('link', { name: 'Diagrams', exact: true }).click();
  await actor.workspace.getByRole('combobox', { name: 'View', exact: true })
    .selectOption({ label: 'How the shop serves its customers' });
  await actor.workspace.getByText('Diagram geometry requires access to the views graph.', { exact: true }).waitFor();
  assert.equal(await actor.workspace.locator('la-gram-diagram-preview, canvas').count(), 0);
  assert.equal(await button(actor, 'Edit in la-gram').count(), 0);
  await actor.review.click();
  for (const label of [
    'Submit for review', 'Load review', 'Publish', 'Preview merge',
    'Download change set', 'Save RDF', 'Download original RDF',
  ]) {
    const control = button(actor, label);
    assert(await control.count() === 0 || await control.isDisabled(), `Scoped Workspace offered ${label}`);
  }
  const reviewId = actor.workspace.getByRole('textbox', { name: 'Review ID', exact: true });
  assert(await reviewId.count() === 0 || await reviewId.isDisabled(), 'Scoped Workspace offered review loading');
  assert.equal(await actor.workspace.getByRole('combobox', { name: 'Review to inspect', exact: true }).count(), 0);
  await actor.inventory.click();
}

/** Returns `text` as a pattern that matches that text and nothing else. */
const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Returns how the other members see the account of `session`: by its name, or without one as Member with the last
 * four characters of its id (Req 9.7).
 */
const shownAs = session => session.name ?? `Member ${session.actorId.slice(-4)}`;

/** Returns the group of reviews on Home under the heading `label`. */
function homeGroup(actor, label) {
  return actor.workspace.locator('.law-home-reviews section')
    .filter({ has: actor.page.getByRole('heading', { name: label, exact: true }) });
}

/**
 * Checks that the session names the editor by the id that the editor's reviews carry, and that the editor's mark in
 * the top bar opens the editor's name and the address that the issuer verified (Req 4.7). Home lists the proposal
 * among the editor's own, its link opens the proposal in Review, and Review's list names the editor as its author
 * (Req 5.2, 9.4).
 */
async function checkOwnProposal(editor, review, reviewPath, title) {
  const { actorId, email, name } = editor.session;
  assert.equal(actorId, review.authorId);
  assert.equal(email, `${editor.session.subject}@example.test`);
  const topbar = editor.workspace.locator('.law-topbar');
  const mark = topbar.getByRole('button', { name: `Your account, ${name ?? email}`, exact: true });
  await mark.click();
  // An account without a name is shown as the other members see it.
  assert.deepEqual(await topbar.locator('.law-account-panel > p').allInnerTexts(), [name ?? `Member ${actorId.slice(-4)}`, email]);
  await editor.page.keyboard.press('Escape');
  await topbar.locator('.law-account-panel').waitFor({ state: 'detached' });
  await editor.workspace.getByRole('link', { name: 'Home', exact: true }).click();
  const proposal = homeGroup(editor, 'Your proposals')
    .getByRole('link', { name: new RegExp(`^${title} · Ready to publish · `) });
  const [opened] = await Promise.all([
    editor.page.waitForResponse(item => new URL(item.url()).pathname === reviewPath && item.request().method() === 'GET'),
    proposal.click(),
  ]);
  assert.equal(opened.status(), 200);
  assert.equal((await opened.json()).id, review.id);
  const listed = editor.workspace.getByRole('combobox', { name: 'Review to inspect', exact: true })
    .locator(`option[value="${review.id}"]`);
  assert.match(await listed.textContent(), new RegExp(`^${title} · You · Ready to publish · `));
}

/**
 * Checks the History of the element the editor renamed, once the curator has published the rename (Req 7.7, PD-24).
 * It lists the rename, then the model's first version, which already held the element. The rename names the editor
 * as the platform names its author, by name and never by address (Req 9.7). The viewer reads no reviews, and is told
 * that a member published the change: the platform gives the publisher's id without a name. The curator, who published
 * it, may open its review, and *Open review* opens it in Review.
 */
async function checkHistory(curator, viewer, branchId, review, reviewPath, title) {
  const versionsPath = `${viewer.modelPath}/branches/${branchId}/versions`;
  const byMember = `Published by Member ${curator.session.actorId.slice(-4)}`;
  for (const [actor, publisher] of [[viewer, byMember], [curator, 'Published by you']]) {
    await actor.inventory.click();
    await name(actor, title).click();
    await actor.workspace.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
    const tabs = actor.workspace.getByRole('navigation', { name: 'Fact sheet tabs', exact: true });
    const [listed] = await Promise.all([
      actor.page.waitForResponse(item => new URL(item.url()).pathname === versionsPath && item.request().method() === 'GET'),
      tabs.getByRole('link', { name: 'History', exact: true }).click(),
    ]);
    assert.equal(listed.status(), 200);
    const { versions } = await listed.json();
    assert.deepEqual(versions.map(version => version.review), [actor === curator ? review.id : undefined, undefined]);
    const entries = actor.workspace.locator('.law-history ol > li');
    await entries.nth(1).waitFor();
    assert.equal(await entries.count(), 2);
    const rename = entries.first();
    assert.equal(await rename.getByRole('heading', { level: 3 }).textContent(), title);
    // The line has the date, the author when the platform names one to this account, and the origin.
    const [{ authorId, authorName }] = versions;
    const author = authorId === undefined ? '' : ` · ${literal(authorName ?? `Member ${authorId.slice(-4)}`)}`;
    const line = await rename.locator('p').first().textContent();
    assert.match(line, new RegExp(`${author} · Workspace$`));
    assert.doesNotMatch(line, /@/);
    await rename.getByText(publisher, { exact: true }).waitFor();
    await rename.getByText('Changed: Name', { exact: true }).waitFor();
    assert.equal(await entries.nth(1).getByRole('heading', { level: 3 }).textContent(), "The model's first version");
    await entries.nth(1).getByText('Added', { exact: true }).waitFor();
    const open = rename.getByRole('link', { name: 'Open review', exact: true });
    if (actor === viewer) {
      assert.equal(await open.count(), 0);
      continue;
    }
    const [opened] = await Promise.all([
      actor.page.waitForResponse(item => new URL(item.url()).pathname === reviewPath && item.request().method() === 'GET'),
      open.click(),
    ]);
    assert.equal(opened.status(), 200);
    assert.equal((await opened.json()).id, review.id);
  }
  await viewer.inventory.click();
}

async function qualify(browser, config, assets, backend) {
  const modelId = config.models[backend];
  const editor = await openWorkspace(browser, config, assets, modelId, 'editor');
  const curator = await openWorkspace(browser, config, assets, modelId, 'curator');
  const viewer = await openWorkspace(browser, config, assets, modelId, 'viewer');
  const base = config.baseUrl;
  const model = editor.modelPath;
  const { branches } = await api(editor, base, `${model}/branches`);
  const main = branches.find(branch => branch.name === 'main');
  assert(main, 'Expected a main branch in the hosted test model');
  const branch = `${model}/branches/${main.id}`;
  const initial = `${model}/versions/${main.headVersion}`;
  const seed = await api(viewer, base, initial);
  const original = await api(viewer, base, `${initial}/rdf`);
  assert.equal(sha256(original), seed.sha256);
  assert.equal(seed.assetBundle.sha256, assets.digest);
  const scoped = await openWorkspace(browser, config, assets, modelId, 'scoped-editor');
  const scopedAccess = await api(scoped, base, `${model}/editing-access`);
  assert(scopedAccess.propose && !scopedAccess.publish && !scopedAccess.directSave);
  await assertScope(scoped, base, initial, ['model', 'semantic'], seed, original);
  await assertScopedWorkspace(scoped);
  const missingModel = await openWorkspace(browser, config, assets, modelId, 'scoped-curator',
    'This graph scope does not include the model graph needed to open in Workspace.');
  await assertScope(missingModel, base, initial, ['semantic'], seed, original);
  assert.deepEqual(missingModel.problems, [], 'Browser errors opening a model without its metadata graph');
  await missingModel.context.close();

  await name(viewer, 'Payments').press('F2');
  assert.equal(await viewer.workspace.getByRole('dialog', { name: 'Edit Name' }).count(), 0);
  await viewer.review.click();
  assert.equal(await button(viewer, 'Submit for review').count(), 0);
  assert.equal(await button(viewer, 'Publish').count(), 0);
  // This real-server negative control shows the specific browser write requires CSRF.
  const withoutCsrf = await editor.context.request.post(base + `${branch}/change-sets`, { data: {} });
  assert.equal(withoutCsrf.status(), 403);

  const renamed = 'Payments OIDC browser qualification';
  await rename(editor, 'Payments', renamed);
  await editor.review.click();
  await editor.workspace.getByRole('textbox', { name: 'Review title', exact: true }).fill(renamed);
  const review = await clickApi(editor, button(editor, 'Submit for review'), `${branch}/change-sets`, 'POST', 201);
  const { issuer, subject } = editor.session;
  assert.equal(review.authorId, `oidc-${sha256(JSON.stringify([issuer, subject]))}`);
  assert.equal(review.state, 'ready');
  assert.equal(review.baseVersion, main.headVersion);
  assert.equal((await api(viewer, base, branch)).headVersion, main.headVersion);
  const reviewPath = `${model}/reviews/${review.id}`;
  await checkOwnProposal(editor, review, reviewPath, renamed);
  await editor.workspace.getByRole('heading', { name: 'Ready to publish', exact: true }).waitFor();
  assert.equal(await button(editor, 'Publish').count(), 0);

  const candidate = await api(curator, base, `${reviewPath}/rdf`);
  assert.equal(sha256(candidate), review.candidateSha256);
  assert(candidate.includes(Buffer.from(`"${renamed}"`)));
  // A curator's Home lists the proposal as waiting for review, with its author by name and not by address
  // (Req 5.2, 9.7).
  await curator.workspace.getByRole('link', { name: 'Home', exact: true }).click();
  await homeGroup(curator, 'Waiting for review')
    .getByRole('link', { name: new RegExp(`^${renamed} · ${literal(shownAs(editor.session))} · Ready to publish · `) }).waitFor();
  await curator.review.click();
  const loaded = await inspectListedReview(curator, reviewPath, review.id, renamed);
  assert.equal(loaded.id, review.id);
  await curator.workspace.getByText(review.candidateSha256, { exact: true }).waitFor();
  const published = await clickApi(curator, button(curator, 'Publish'), `${reviewPath}/publish`, 'POST', 201);
  assert.equal(published.sha256, review.candidateSha256);
  assert.deepEqual(published.parents, [main.headVersion]);
  assert.deepEqual(published.assetBundle, seed.assetBundle);
  assert.deepEqual(published.graphs, seed.graphs);
  assert.equal((await api(viewer, base, branch)).headVersion, published.id);
  assert.deepEqual(await api(viewer, base, `${model}/versions/${published.id}/rdf`), candidate);
  assert.deepEqual(await api(viewer, base, `${initial}/rdf`), original);

  await viewer.inventory.click();
  await name(viewer, 'Payments').waitFor();
  const refreshedAccess = await clickApi(viewer, button(viewer, 'Refresh version'), `${model}/editing-access`, 'GET', 200);
  assert(!refreshedAccess.propose && !refreshedAccess.publish && !refreshedAccess.directSave);
  await name(viewer, renamed).waitFor();
  await checkHistory(curator, viewer, main.id, review, reviewPath, renamed);
  await button(scoped, 'Refresh version').click();
  await name(scoped, renamed).waitFor();
  await scoped.workspace.getByText('Graph-scoped model', { exact: true }).waitFor();
  await assertScope(scoped, base, `${model}/versions/${published.id}`, ['model', 'semantic'], published, candidate);

  await editor.inventory.click();
  const staleName = 'Unpublished OIDC browser draft';
  await rename(editor, 'Web shop', staleName);
  await editor.review.click();
  const stalePath = `${branch}/change-sets`;
  const stale = await clickApi(editor, button(editor, 'Submit for review'), stalePath, 'POST', 409);
  assert.equal(stale.code, 'head_changed');
  const alerts = editor.workspace.getByRole('alert');
  await alerts.filter({ hasText: 'The draft is still open.' }).waitFor().catch(async cause => {
    throw new Error(`Stale draft notice did not appear. Visible alerts: ${JSON.stringify(await alerts.allTextContents())}`, { cause });
  });
  await editor.inventory.click();
  await name(editor, staleName).waitFor();
  assert(await button(editor, 'Refresh version').isDisabled());
  assert.equal((await api(viewer, base, branch)).headVersion, published.id);
  const merge = await qualifyMerge(editor, curator, viewer, base, published, candidate);
  await qualifyDeleteEdit(editor, curator, viewer, base, published, candidate);
  assert.equal((await api(viewer, base, branch)).headVersion, published.id);

  const expectedStaleError = ({ url, message }) => url === base + stalePath && message.includes('status of 409');
  assert.deepEqual(editor.problems.filter(problem => !expectedStaleError(problem)), [], 'Editor browser errors');
  assert.deepEqual(curator.problems, [], 'Curator browser errors');
  assert.deepEqual(viewer.problems, [], 'Viewer browser errors');
  assert.deepEqual(scoped.problems, [], 'Scoped editor browser errors');
  for (const actor of [editor, curator, viewer, scoped]) await actor.context.close();
  console.log(`PASS ${backend} Workspace OIDC role controls, CSRF, the signed-in account, Home's reviews, review, exact publication, History, refresh and stale draft`);
  console.log(`PASS ${backend} Workspace OIDC graph-scoped opening, exact projection after refresh and missing model graph refusal`);
  console.log(`PASS ${backend} Workspace conflict choices, non-conflicting RDF, both published parents and stale resolution refusal`);
  console.log(`PASS ${backend} delete/edit choices, curator four-eyes review and independent stale source rejection`);
  return { reviewId: review.id, versionId: published.id, merge };
}

const configPath = process.argv[2];
assert(configPath, 'Pass the hosted platform browser qualification configuration file');
const config = JSON.parse(await readFile(configPath, 'utf8'));
for (const value of [config.baseUrl, config.issuerControlUrl]) {
  const url = new URL(value);
  assert(url.protocol === 'http:' && url.hostname === '127.0.0.1' && !url.username && !url.password,
    'Qualification requires loopback platform and OIDC services');
}
assert.equal(config.baseUrl, new URL(config.baseUrl).origin);
const assets = await pinnedKernelAssets();
const systemChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.BROWSER_EXECUTABLE ?? (existsSync(systemChrome) ? systemChrome : undefined);
const browser = await chromium.launch({ headless: true, executablePath });
try {
  const evidence = {};
  for (const backend of ['git', 'rdf4j']) evidence[backend] = await qualify(browser, config, assets, backend);
  await writeFile(config.evidencePath, JSON.stringify(evidence) + '\n');
} finally {
  await browser.close();
}
