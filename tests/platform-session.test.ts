import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlatformSourceConfig } from '../src/config';
import { EditableModel } from '../src/model/editor-session';
import type { PlatformReview } from '../src/sources/model-source';
import { makePlatformAssetSource } from '../src/sources/platform-assets';
import { isPlatformAccessLost, PlatformModelSource, PlatformScopeError } from '../src/sources/platform-source';

const API = '/platform/api/v1';
const MODEL = API + '/tenants/team/models/shop';
const MODEL_IRI = 'https://example.test/shop/model';
const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const BRANCH = { id: 'main-branch', modelId: 'shop', headVersion: 'first', name: 'main' };
const VERSION = {
  id: 'first', modelId: 'shop', modelIri: MODEL_IRI, sha256: EMPTY_SHA, complete: true,
  assetBundle: { id: 'bundle', sha256: '0'.repeat(64) },
  graphs: ['model', 'semantic', 'views', 'provenance'].map(role => ({ role, iri: `https://example.test/shop/graph/${role}` })),
};
const GRAPH_MODEL = VERSION.graphs[0].iri;
const MODEL_TYPE = 'https://meta.linked.archi/core#Model';
const MODEL_QUAD = `<${GRAPH_MODEL}> { <${MODEL_IRI}> a <${MODEL_TYPE}> . }`;
const modelRef = { iri: MODEL_IRI, branchId: BRANCH.id };
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const REVIEW: PlatformReview = {
  id: 'ready-review', modelId: 'shop', branchId: BRANCH.id, targetVersion: VERSION.id,
  state: 'ready', origin: 'workspace', authorId: 'review-author', candidateSha256: EMPTY_SHA,
};
const TARGET_STATEMENT = '<urn:element> <urn:field> "target" .';
const SOURCE_STATEMENT = '<urn:element> <urn:field> "source" .';
const GROUP = {
  id: 'a'.repeat(64), conflictIndexes: [0], target: [TARGET_STATEMENT], source: [SOURCE_STATEMENT],
};
const CONFLICT: PlatformReview = {
  ...REVIEW, id: 'conflict-review', state: 'conflicted', origin: 'merge', candidateSha256: undefined,
  sourceVersion: 'incoming', conflicts: [{
    kind: 'value', subject: 'urn:element', graph: VERSION.graphs[1].iri, predicate: 'urn:field',
  }],
  resolution: { sourceBranchId: 'source-branch', sourceHeadVersion: 'incoming', groups: [GROUP] },
};
const CANDIDATE_RDF = `<${VERSION.graphs[1].iri}> { ${SOURCE_STATEMENT} }`;
const RESOLUTION: PlatformReview = {
  ...REVIEW, id: 'resolved-review', origin: 'merge', sourceVersion: CONFLICT.sourceVersion,
  resolvedFrom: CONFLICT.id, candidateSha256: sha(CANDIDATE_RDF),
};

vi.mock('../src/model/editor-session', () => ({ EditableModel: { open: vi.fn(async (_text, _name, options) => ({
  iri: MODEL_IRI, writable: options.readOnlyProjection === undefined, errors: [], label: 'Shop',
  serialize: vi.fn(() => ''), dispose: vi.fn(),
})) } }));
vi.mock('../src/sources/local-source', () => ({ openLocal: async () => ({ close: async () => undefined }) }));
vi.mock('../src/sources/platform-assets', () => ({ makePlatformAssetSource: vi.fn(async () => ({ kind: 'bundled' })) }));

const config: PlatformSourceConfig = {
  kind: 'platform', url: API, tenantId: 'team', modelId: 'shop',
  assetBase: '/assets/', assetManifestUrl: '/assets/manifest.json',
  authentication: 'session', sourceId: 'host-draft-key',
};

function prepare(version = VERSION, trig = '') {
  const identity = { issuer: 'https://identity.example.test', subject: 'signed-in-user' };
  const access = { propose: true, publish: true };
  let sessionRequests = 0;
  const writes: { readonly request: RequestInit; readonly expectedCsrf: string }[] = [];
  const afterAccess = { work: () => {} };
  const failure = { read: 0, write: 0 };
  const review = { conflicted: CONFLICT, resolved: RESOLUTION, candidateRdf: CANDIDATE_RDF };
  const history = new Map<string, { manifest: typeof VERSION; rdf: string }>();
  history.set(version.id, { manifest: version, rdf: trig });
  const fetcher = vi.fn(async (url: string, request: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === API + '/session') {
      sessionRequests++;
      return Response.json({ ...identity, csrfHeader: 'X-Test-CSRF', csrfToken: `token-${sessionRequests}` });
    }
    if (path === MODEL + '/editing-access') {
      afterAccess.work();
      return Response.json(access);
    }
    if (path === MODEL + '/branches') {
      if (failure.read) return Response.json({ code: 'not_found' }, { status: failure.read });
      return Response.json({ branches: [BRANCH] });
    }
    if (path === MODEL + '/branches/' + BRANCH.id) return Response.json(BRANCH);
    for (const [id, snapshot] of history) {
      if (path === MODEL + '/versions/' + id) return Response.json(snapshot.manifest);
      if (path === MODEL + '/versions/' + id + '/rdf')
        return new Response(snapshot.rdf, { headers: { 'Content-Type': 'application/trig' } });
    }
    if (path === MODEL + '/reviews/conflict-review') return Response.json(review.conflicted);
    if (path === MODEL + '/reviews/conflict-review/resolve') {
      writes.push({ request, expectedCsrf: `token-${sessionRequests}` });
      if (failure.write) return Response.json({ code: 'head_changed' }, { status: failure.write });
      return Response.json(review.resolved);
    }
    if (path === MODEL + '/reviews/resolved-review') return Response.json(review.resolved);
    if (path === MODEL + '/reviews/resolved-review/rdf')
      return new Response(review.candidateRdf, { headers: { 'Content-Type': 'application/trig' } });
    if (path === MODEL + '/reviews/ready-review/publish') {
      writes.push({ request, expectedCsrf: `token-${sessionRequests}` });
      if (failure.write) return Response.json({ code: 'head_changed' }, { status: failure.write });
      return Response.json({ ...VERSION, id: 'published' });
    }
    throw new Error('Unexpected request ' + path);
  });
  vi.stubGlobal('fetch', fetcher);
  const bearer = vi.fn(async () => 'host-token');
  const source = (settings: Partial<PlatformSourceConfig> = {}) => new PlatformModelSource({ ...config, ...settings }, bearer);
  return { access, afterAccess, bearer, failure, fetcher, history, identity, review, source, writes };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('platform session transport', () => {
  it('uses the host API prefix and takes the intersection of server and host access', async () => {
    const { source, access, fetcher, bearer } = prepare();
    const session = source();
    expect(await session.capabilities()).toMatchObject({ write: 'propose', publish: true });
    expect(session.sourceId).toBeUndefined();
    expect(await source({ access: 'read' }).capabilities()).toMatchObject({ write: 'none', publish: false });
    expect(await source({ access: 'propose' }).capabilities()).toMatchObject({ write: 'propose', publish: false });
    expect(await source({ access: 'publish' }).capabilities()).toMatchObject({ write: 'none', publish: true });
    access.propose = false;
    access.publish = false;
    expect(await session.capabilities()).toMatchObject({ write: 'none', publish: false });
    expect(fetcher.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(expect.arrayContaining([
      API + '/session', MODEL + '/editing-access',
    ]));
    for (const [, request] of fetcher.mock.calls) {
      expect(request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store' });
      expect(new Headers(request.headers).has('Authorization')).toBe(false);
      expect(new Headers(request.headers).has('X-Test-CSRF')).toBe(false);
    }
    expect(bearer).not.toHaveBeenCalled();
  });

  it('sends the advertised fresh CSRF header for every publication', async () => {
    const { source, writes, bearer } = prepare();
    const opened = await source().open({ iri: MODEL_IRI, branchId: BRANCH.id });
    try {
      await expect(opened.platform!.publish(REVIEW)).resolves.toEqual({ id: 'published' });
      await expect(opened.platform!.publish(REVIEW)).resolves.toEqual({ id: 'published' });
      const observed = writes.map(({ request, expectedCsrf }) => {
        const headers = new Headers(request.headers);
        expect(request).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'error' });
        expect(headers.get('X-Test-CSRF')).toBe(expectedCsrf);
        expect(headers.get('Content-Type')).toBe('application/json');
        expect(headers.has('Authorization')).toBe(false);
        expect(JSON.parse(String(request.body))).toEqual({ expectedHeadVersion: 'first', candidateSha256: EMPTY_SHA });
        return expectedCsrf;
      });
      expect(observed[0]).not.toBe(observed[1]);
      expect(bearer).not.toHaveBeenCalled();
    } finally {
      await opened.close();
    }
  });

  it('stages only opaque choices pinned to both heads and checks the resulting review diff', async () => {
    const { source, writes } = prepare();
    const opened = await source().open(modelRef);
    try {
      const { review } = await opened.platform!.review(CONFLICT.id);
      expect(review).toEqual(CONFLICT);
      const resolve = opened.platform!.resolveMerge!;
      await expect(resolve(review, [])).rejects.toThrow('Choose a side for every merge conflict group');
      await expect(resolve(review, [{ id: 'b'.repeat(64), side: 'target' }])).rejects.toThrow('Choose a side');
      await expect(resolve({ ...review, targetVersion: 'old' }, [{ id: GROUP.id, side: 'source' }]))
        .rejects.toThrow('Open the current target branch');
      expect(writes).toEqual([]);
      const inspected = await resolve(review, [{ id: GROUP.id, side: 'source' }]);
      expect(writes).toHaveLength(1);
      const [{ request, expectedCsrf }] = writes;
      expect(request).toMatchObject({ method: 'POST', credentials: 'same-origin', redirect: 'error' });
      expect(new Headers(request.headers).get('X-Test-CSRF')).toBe(expectedCsrf);
      expect(JSON.parse(String(request.body))).toEqual({
        expectedHeadVersion: VERSION.id, expectedSourceHeadVersion: 'incoming',
        choices: [{ id: GROUP.id, side: 'source' }],
      });
      expect(inspected.review).toEqual(RESOLUTION);
      expect(inspected.removed).toEqual([]);
      expect(inspected.added).toMatchObject([{ object: { value: 'source' }, graph: { value: VERSION.graphs[1].iri } }]);
    } finally {
      await opened.close();
    }
  });

  it('inspects immutable target and candidate snapshots when the opened branch has another head', async () => {
    const { source, history, review } = prepare();
    const base = `${MODEL_QUAD}\n<${VERSION.graphs[1].iri}> { ${TARGET_STATEMENT} }`;
    history.set('original', { manifest: { ...VERSION, id: 'original', sha256: sha(base) }, rdf: base });
    review.candidateRdf = `${MODEL_QUAD}\n${CANDIDATE_RDF}`;
    review.resolved = { ...RESOLUTION, targetVersion: 'original', candidateSha256: sha(review.candidateRdf) };
    const opened = await source().open(modelRef);
    try {
      const { snapshots, removed, added } = await opened.platform!.review(RESOLUTION.id);
      const identity = { subject: { value: MODEL_IRI }, graph: { value: GRAPH_MODEL } };
      const target = { object: { value: 'target' }, graph: { value: VERSION.graphs[1].iri } };
      const candidate = { object: { value: 'source' }, graph: { value: VERSION.graphs[1].iri } };
      expect(snapshots?.before).toMatchObject([identity, target]);
      expect(snapshots?.after).toMatchObject([identity, candidate]);
      expect(removed).toMatchObject([target]);
      expect(added).toMatchObject([candidate]);
    } finally { await opened.close(); }
  });

  it('does not request candidate RDF when the target version is only partially visible', async () => {
    const { source, history, review, fetcher } = prepare();
    history.set('restricted', { manifest: { ...VERSION, id: 'restricted', complete: false,
      graphs: VERSION.graphs.slice(0, 1) }, rdf: '' });
    review.resolved = { ...RESOLUTION, targetVersion: 'restricted' };
    const opened = await source().open(modelRef);
    try {
      await expect(opened.platform!.review(RESOLUTION.id)).rejects.toBeInstanceOf(PlatformScopeError);
      expect(fetcher.mock.calls.some(([url]) => url.endsWith('/reviews/resolved-review/rdf'))).toBe(false);
    } finally { await opened.close(); }
  });

  it('rejects invalid groups, unverifiable RDF, and a resolution of a different review', async () => {
    const { source, review, writes } = prepare();
    const opened = await source().open(modelRef);
    try {
      const platform = opened.platform!;
      review.conflicted = { ...CONFLICT, resolution: { ...CONFLICT.resolution!,
        groups: [{ ...GROUP, conflictIndexes: [1] }],
      } };
      await expect(platform.review(CONFLICT.id)).rejects.toThrow('invalid merge choices');
      review.conflicted = { ...CONFLICT, conflicts: [
        ...CONFLICT.conflicts!, { ...CONFLICT.conflicts![0], subject: 'urn:other-element' },
      ] };
      await expect(platform.review(CONFLICT.id)).rejects.toThrow('invalid merge choices');
      expect(writes).toEqual([]);
      const choices = [{ id: GROUP.id, side: 'source' }] as const;
      review.candidateRdf = CANDIDATE_RDF.replace('source', 'tampered');
      await expect(platform.resolveMerge!(CONFLICT, choices)).rejects.toThrow('differs from its platform digest');
      review.candidateRdf = CANDIDATE_RDF;
      review.resolved = { ...RESOLUTION, resolvedFrom: 'different-review' };
      await expect(platform.resolveMerge!(CONFLICT, choices)).rejects.toThrow('does not match the reviewed branches and versions');
    } finally {
      await opened.close();
    }
  });

  it('rejects an account change before a mutation and cannot resume the old adapter', async () => {
    const { identity, source, writes, fetcher } = prepare();
    const opened = await source().open({ iri: MODEL_IRI, branchId: BRANCH.id });
    try {
      identity.issuer = 'https://another-issuer.example.test';
      const error = await opened.platform!.publish(REVIEW).catch((failure: unknown) => failure);
      expect(error).toMatchObject({ message: expect.stringContaining('sign-in changed') });
      expect(isPlatformAccessLost(error)).toBe(true);
      expect(writes).toEqual([]);
      identity.issuer = 'https://identity.example.test';
      const count = fetcher.mock.calls.length;
      await expect(opened.platform!.branches()).rejects.toThrow('sign-in changed');
      expect(fetcher).toHaveBeenCalledTimes(count);
    } finally {
      await opened.close();
    }
  });

  it('discards an in-flight model response if its active account changed', async () => {
    const { identity, source, afterAccess } = prepare();
    afterAccess.work = () => { identity.subject = 'new-user'; };
    await expect(source().capabilities()).rejects.toThrow('sign-in changed');
  });

  it('classifies denied reads as access loss and preserves the HTTP failure', async () => {
    const { source, failure } = prepare();
    const adapter = source();
    for (const status of [401, 403, 404]) {
      failure.read = status;
      const error = await adapter.listModels().catch((caught: unknown) => caught);
      expect(error).toMatchObject({ status, code: 'not_found' });
      expect(isPlatformAccessLost(error)).toBe(true);
    }
  });

  it('leaves mutation refusals separate from access loss', async () => {
    const { source, failure } = prepare();
    const opened = await source().open(modelRef);
    try {
      for (const status of [409, 403]) {
        failure.write = status;
        const error = await opened.platform!.publish(REVIEW).catch((caught: unknown) => caught);
        expect(error).toMatchObject({ status, code: 'head_changed' });
        expect(isPlatformAccessLost(error)).toBe(false);
      }
    } finally {
      await opened.close();
    }
  });

  it('keeps bearer defaults and its explicit draft recovery key', async () => {
    const { source, fetcher, bearer } = prepare();
    const legacy = source({ authentication: undefined, access: 'publish' });
    expect(await legacy.capabilities()).toMatchObject({ write: 'none', publish: true });
    expect(legacy.sourceId).toContain('host-draft-key');
    await legacy.listModels();
    expect(fetcher.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([MODEL + '/branches', MODEL + '/versions/first']);
    expect(bearer).toHaveBeenCalledTimes(2);
    for (const [, request] of fetcher.mock.calls) {
      expect(request.credentials).toBe('omit');
      expect(new Headers(request.headers).get('Authorization')).toBe('Bearer host-token');
    }
  });
});

describe('platform graph-scoped snapshots', () => {
  it('opens the verified model-only RDF as a read-only projection without serializing an editable snapshot', async () => {
    const projection = { ...VERSION, complete: false, graphs: VERSION.graphs.slice(0, 1), sha256: sha(MODEL_QUAD) };
    const { source, fetcher } = prepare(projection, MODEL_QUAD);
    const opened = await source().open(modelRef);
    try {
      expect(opened.readOnly).toBe(true);
      expect(opened.platform?.visibleGraphRoles).toEqual(['model']);
      expect(EditableModel.open).toHaveBeenCalledWith(MODEL_QUAD, 'shop.trig', expect.objectContaining({
        readOnlyProjection: { modelIri: MODEL_IRI },
      }));
      const editor = await vi.mocked(EditableModel.open).mock.results[0].value;
      expect(editor.serialize).not.toHaveBeenCalled();
      const count = fetcher.mock.calls.length;
      await expect(opened.submit({ id: 'draft', model: modelRef, base: { id: VERSION.id }, origin: 'workspace',
        intent: 'propose', trig: '', sha256: EMPTY_SHA })).resolves.toMatchObject({ status: 'refused' });
      await expect(opened.platform!.review(REVIEW.id)).rejects.toThrow('read-only');
      await expect(opened.platform!.previewMerge(BRANCH)).rejects.toThrow('read-only');
      await expect(opened.platform!.resolveMerge!(CONFLICT, [{ id: GROUP.id, side: 'source' }])).rejects.toThrow('read-only');
      await expect(opened.platform!.publish(REVIEW)).rejects.toThrow('read-only');
      expect(fetcher).toHaveBeenCalledTimes(count);
      await expect(opened.platform!.branches()).resolves.toEqual([BRANCH]);
    } finally {
      await opened.close();
    }
  });

  it('rejects a scoped manifest without model metadata before retrieving assets or RDF', async () => {
    const { source, fetcher } = prepare({ ...VERSION, complete: false, graphs: VERSION.graphs.slice(1, 2) });
    const result = await source().open(modelRef).catch((error: unknown) => error);
    expect(result).toBeInstanceOf(PlatformScopeError);
    expect(result).toMatchObject({ message: 'This graph scope does not include the model graph needed to open in Workspace.' });
    expect(makePlatformAssetSource).not.toHaveBeenCalled();
    expect(fetcher.mock.calls.some(([url]) => new URL(url).pathname.endsWith('/rdf'))).toBe(false);
  });

  it.each([
    { complete: true, graphs: VERSION.graphs.slice(0, 1) },
    { complete: false, graphs: VERSION.graphs },
    { complete: false, graphs: [] },
    { complete: false, graphs: [VERSION.graphs[0], VERSION.graphs[0]] },
  ])('rejects an inconsistent graph-scope manifest', async scope => {
    const { source } = prepare({ ...VERSION, ...scope });
    await expect(source().open(modelRef)).rejects.toThrow('invalid version manifest');
    expect(makePlatformAssetSource).not.toHaveBeenCalled();
  });

  it('rejects a checksummed projection containing RDF in a graph outside its manifest', async () => {
    const extra = `${MODEL_QUAD}\n<${VERSION.graphs[1].iri}> { <urn:element> <urn:field> "outside scope" . }`;
    const { source } = prepare({ ...VERSION, complete: false, graphs: VERSION.graphs.slice(0, 1), sha256: sha(extra) }, extra);
    const result = await source().open(modelRef).catch((error: unknown) => error);
    expect(result).toBeInstanceOf(PlatformScopeError);
    expect(result).toMatchObject({ message: expect.stringContaining('outside its version manifest') });
    expect(EditableModel.open).not.toHaveBeenCalled();
  });

  it('rejects visible RDF that differs from its manifest digest', async () => {
    const { source } = prepare({ ...VERSION, complete: false, graphs: VERSION.graphs.slice(0, 1) }, MODEL_QUAD);
    await expect(source().open(modelRef)).rejects.toThrow('differs from its platform digest');
    expect(EditableModel.open).not.toHaveBeenCalled();
  });

  it('requires an exact model type statement in the authorized model graph', async () => {
    const foreign = MODEL_QUAD.replace(MODEL_IRI, 'urn:other-model');
    const { source } = prepare({ ...VERSION, complete: false, graphs: VERSION.graphs.slice(0, 1), sha256: sha(foreign) }, foreign);
    await expect(source().open(modelRef)).rejects.toThrow('model identity does not match');
    expect(EditableModel.open).not.toHaveBeenCalled();
  });
});

describe('branch review directory and policy', () => {
  const settings = { workspaceId: 'architecture', reviewPolicy: 'optional', manageReviewPolicy: true, directSave: true };

  it('lists only valid entries for the selected branch and distinguishes publication history', async () => {
    const { source, fetcher } = prepare();
    const previous = fetcher.getMockImplementation()!;
    const summary = { ...REVIEW, state: 'published', message: 'Move the checkout service', createdAt: '2026-12-10T12:00:00Z' };
    fetcher.mockImplementation(async (url, request) => new URL(url).pathname === MODEL + '/branches/' + BRANCH.id + '/reviews'
      ? Response.json({ reviews: [summary] }) : previous(url, request));
    const opened = await source().open(modelRef);
    try {
      await expect(opened.platform!.reviews!()).resolves.toEqual([summary]);
      summary.branchId = 'other-branch';
      await expect(opened.platform!.reviews!()).rejects.toThrow('invalid list');
    } finally { await opened.close(); }
  });

  it('uses the bound workspace and fresh CSRF on an administrator policy change', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, settings);
    const previous = fetcher.getMockImplementation()!;
    let patch: RequestInit | undefined;
    fetcher.mockImplementation(async (url, request) => {
      if (new URL(url).pathname !== API + '/tenants/team/workspaces/architecture') return previous(url, request);
      patch = request;
      return Response.json({ id: 'architecture', reviewPolicy: 'four-eyes' });
    });
    const adapter = source();
    const offered = await adapter.capabilities();
    expect(offered).toMatchObject({ administer: true, reviewSettings: { policy: 'optional', directSave: true } });
    expect(await source({ access: 'read' }).capabilities()).toMatchObject({
      administer: false, reviewSettings: { directSave: false },
    });
    const opened = await adapter.open(modelRef);
    try {
      await opened.platform!.setReviewPolicy!(offered.reviewSettings!, 'four-eyes');
      expect(patch?.method).toBe('PATCH');
      expect(new Headers(patch?.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      expect(JSON.parse(String(patch?.body))).toEqual({ reviewPolicy: 'four-eyes', expectedReviewPolicy: 'optional' });
    } finally { await opened.close(); }
  });

  it('distinguishes deliberate direct publication from curator publication and honors host limits', async () => {
    const { source, writes } = prepare();
    const editor = await source({ access: 'propose' }).open(modelRef);
    const reader = await source({ access: 'read' }).open(modelRef);
    try {
      await expect(editor.platform!.publish(REVIEW)).rejects.toThrow('publication');
      await expect(reader.platform!.publish(REVIEW, 'direct')).rejects.toThrow('publication');
      expect(writes).toHaveLength(0);
      await editor.platform!.publish(REVIEW, 'direct');
      expect(JSON.parse(String(writes[0].request.body))).toEqual({
        expectedHeadVersion: 'first', candidateSha256: EMPTY_SHA, mode: 'direct',
      });
    } finally { await editor.close(); await reader.close(); }
  });
});
