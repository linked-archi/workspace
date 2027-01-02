import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlatformSourceConfig } from '../src/config';
import { EditableModel } from '../src/model/editor-session';
import type { PlatformReview } from '../src/sources/model-source';
import { makePlatformAssetSource } from '../src/sources/platform-assets';
import { invitationLinkBase, isPlatformAccessLost, PlatformModelSource, PlatformScopeError } from '../src/sources/platform-source';
import { readMemberDirectory, type MemberDirectory } from '../src/sources/workspace-members';
import { setRefusal, type PublishedSet } from '../src/sources/metamodel-sets';
import { changedSearch, searchRefusal } from '../src/sources/model-searches';
import { sharedReportRefusal } from '../src/sources/shared-reports';
import { accountRefusal } from '../src/sources/account';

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
  serialize: vi.fn(() => ''), dispose: vi.fn(), declareMetamodels: vi.fn(async () => undefined),
})) } }));
vi.mock('../src/sources/local-source', () => ({
  openLocal: async () => ({ close: async () => undefined }),
  // The digest a submission is checked with, as the local source computes it.
  digest: async (text: string) => sha(text),
}));
// A version opens on a stand-in for its pinned assets; a stored set is read as the module reads it.
vi.mock('../src/sources/platform-assets', async original => ({
  ...await original<typeof import('../src/sources/platform-assets')>(),
  makePlatformAssetSource: vi.fn(async () => ({ kind: 'bundled' })),
}));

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
  // The bundle the opened version pins beside the bundled assets: its index and its documents by SHA-256.
  const bundle: { index?: Uint8Array<ArrayBuffer>; readonly documents: Map<string, Uint8Array<ArrayBuffer>> } = { documents: new Map() };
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
      const stored = path === MODEL + '/versions/' + id + '/asset-bundle' ? bundle.index
        : bundle.documents.get(path.replace(MODEL + '/versions/' + id + '/asset-bundle/documents/', ''));
      if (stored) return new Response(stored);
      if (path.startsWith(MODEL + '/versions/' + id + '/asset-bundle')) return Response.json({ code: 'not_found' }, { status: 404 });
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
  return { access, afterAccess, bearer, bundle, failure, fetcher, history, identity, review, source, writes };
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

  it('reads the bundle a version pins with the signed-in session, and names none to a bearer host (Req 2.3)', async () => {
    const { source, bundle, fetcher, bearer } = prepare();
    const shapes = new TextEncoder().encode('# Shapes of an extension\n');
    const pinned = sha('# Shapes of an extension\n');
    bundle.index = new TextEncoder().encode('{"documents": []}\n');
    bundle.documents.set(pinned, shapes);
    const stored = MODEL + '/versions/first/asset-bundle';
    const opened = await source().open(modelRef);
    try {
      const [pin, assets] = vi.mocked(makePlatformAssetSource).mock.calls.at(-1)!;
      expect(pin).toEqual(VERSION.assetBundle);
      const reader = assets.extension!;
      // Nothing of the bundle is asked for until the asset source finds that the pin is not the bundled set.
      const requested = () => fetcher.mock.calls.filter(([url]) => new URL(url).pathname.startsWith(stored));
      expect(requested()).toEqual([]);
      // Compared as plain numbers: the response's buffer and the test's arrays are of different realms under jsdom.
      expect([...new Uint8Array(await reader.index())]).toEqual([...bundle.index]);
      expect([...new Uint8Array(await reader.document(pinned))]).toEqual([...shapes]);
      // A refusal keeps its status: a version that can no longer be read is lost access, not a broken bundle.
      const refusal = await reader.document('0'.repeat(64)).catch(failure => failure);
      expect(refusal).toMatchObject({ status: 404, code: 'not_found' });
      expect(isPlatformAccessLost(refusal)).toBe(true);
      for (const digest of ['', '../rdf', pinned.toUpperCase(), pinned + '/..'])
        await expect(reader.document(digest)).rejects.toThrow('Invalid metamodel document digest.');
      expect(requested().map(([url]) => new URL(url).pathname)).toEqual([
        stored, `${stored}/documents/${pinned}`, `${stored}/documents/${'0'.repeat(64)}`,
      ]);
      for (const [, request] of requested()) {
        expect(request).toMatchObject({ method: 'GET', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store' });
        expect(new Headers(request.headers).has('X-Test-CSRF')).toBe(false);
        expect(new Headers(request.headers).has('Authorization')).toBe(false);
      }
      expect(bearer).not.toHaveBeenCalled();
    } finally { await opened.close(); }
    // The bearer host's platform stores no bundles: the asset source is given no reader and refuses another pin.
    const hosted = await source({ authentication: 'bearer' }).open(modelRef);
    try {
      expect(vi.mocked(makePlatformAssetSource).mock.calls.at(-1)![1]).not.toHaveProperty('extension');
    } finally { await hosted.close(); }
  });

  it('tells the asset source which earlier bundled sets the host reads with its own (Req 2.3, WD-77)', async () => {
    const { source } = prepare();
    const earlier = ['a'.repeat(64), 'b'.repeat(64)];
    const named = await source({ earlierAssetDigests: earlier }).open(modelRef);
    try {
      expect(vi.mocked(makePlatformAssetSource).mock.calls.at(-1)![1].earlier).toEqual(earlier);
    } finally { await named.close(); }
    // A host that names none has one set, and a version pinned to another digest is refused as before.
    const plain = await source().open(modelRef);
    try {
      expect(vi.mocked(makePlatformAssetSource).mock.calls.at(-1)![1].earlier).toEqual([]);
    } finally { await plain.close(); }
    for (const invalid of [['abc'], 'a'.repeat(64), [7], ['A'.repeat(64)], Array.from({ length: 65 }, () => 'a'.repeat(64))])
      expect(() => source({ earlierAssetDigests: invalid as never })).toThrow('The earlier asset digests must be SHA-256 digests.');
  });

  it("says whose drafts the browser keeps once the session has named the account, without the account's address (WD-95)", async () => {
    const { source, identity } = prepare();
    const actorId = 'oidc-' + 'a'.repeat(64);
    Object.assign(identity, { actorId, email: 'signed-in@example.test' });
    const hosted = source();
    expect(hosted.draftScope()).toBeUndefined();
    await hosted.listModels();
    const scope = hosted.draftScope()!;
    expect(scope.account).toBe(actorId);
    expect([scope.service, scope.model].map(address => new URL(address).pathname)).toEqual([API + '/tenants/team', MODEL]);
    expect(JSON.stringify(scope)).not.toContain('signed-in@example.test');
  });

  it('keeps bearer defaults and its explicit draft recovery key', async () => {
    const { source, fetcher, bearer } = prepare();
    const legacy = source({ authentication: undefined, access: 'publish' });
    expect(await legacy.capabilities()).toMatchObject({ write: 'none', publish: true });
    expect(legacy.sourceId).toContain('host-draft-key');
    expect(legacy.draftScope()).toBeUndefined();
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

describe('the signed-in account', () => {
  const actorId = 'oidc-' + 'a'.repeat(64);

  it('gives the account as the identity: its id, its name, and its address when the provider verified one', async () => {
    const { identity, source } = prepare();
    Object.assign(identity, { actorId, email: 'alex@example.test', name: 'Alex Example' });
    expect((await source().capabilities()).identity).toEqual({ actorId, name: 'Alex Example', address: 'alex@example.test' });
    // The address is never given as the name: other screens show the name, and Home finds subscriptions by the address.
    delete (identity as { name?: string }).name;
    expect((await source().capabilities()).identity).toEqual({ actorId, address: 'alex@example.test' });
    delete (identity as { email?: string }).email;
    expect((await source().capabilities()).identity).toEqual({ actorId });
  });

  it('gives no identity when the session names no account id, or the host signs requests with a bearer token', async () => {
    const { source } = prepare();
    expect((await source().capabilities()).identity).toBeUndefined();
    expect((await source({ authentication: 'bearer' }).capabilities()).identity).toBeUndefined();
  });

  it('refuses a session whose account id, address or name is not valid', async () => {
    for (const invalid of [{ actorId: 'oidc-short' }, { actorId: 42 }, { actorId, email: '' }, { actorId, email: 'a'.repeat(255) },
      { actorId, name: ' ' }, { actorId, name: 'a'.repeat(81) }, { actorId, name: 'Alex\nExample' }, { actorId, name: 7 }]) {
      const { identity, source } = prepare();
      Object.assign(identity, invalid);
      await expect(source().capabilities()).rejects.toThrow('invalid sign-in metadata');
    }
  });
});

describe("the account's own name and settings (Req 4.7, PD-31)", () => {
  const ACCOUNT = API + '/tenants/team/account';
  const first = { revision: 'a'.repeat(64), name: 'Alex Example', providerName: 'Alex Example', settings: {} };
  const second = { revision: 'b'.repeat(64), name: 'Alex', chosenName: 'Alex', providerName: 'Alex Example', settings: { formats: 'en-GB' } };

  /** Answers the account's address: the account as it is, and `second` after a change. `refuse` makes it refuse. */
  function withAccount() {
    const prepared = prepare();
    const previous = prepared.fetcher.getMockImplementation()!;
    const requests: RequestInit[] = [];
    const state: { refuse?: { status: number; code: string } } = {};
    prepared.fetcher.mockImplementation(async (url, request) => {
      if (new URL(url).pathname !== ACCOUNT) return previous(url, request);
      requests.push(request);
      if (state.refuse) return Response.json({ code: state.refuse.code, message: 'Refused.' }, { status: state.refuse.status });
      return Response.json(request.method === 'PATCH' ? second : first);
    });
    return { ...prepared, requests, state };
  }

  it("offers them with the platform's sign-in, also under a host limit, and never to a bearer host", () => {
    const { source } = prepare();
    expect(source().account).toBeDefined();
    expect(source({ access: 'read' }).account).toBeDefined();
    expect(source({ authentication: 'bearer' }).account).toBeUndefined();
  });

  it('reads the account, and changes it against the revision that was read, with fresh CSRF', async () => {
    const { source, requests } = withAccount();
    const account = source().account!;
    await expect(account.read()).resolves.toEqual(first);
    expect(requests[0].method).toBe('GET');

    const change = { chosenName: 'Alex', settings: { formats: 'en-GB', firstModel: null } };
    await expect(account.change(first.revision, change)).resolves.toEqual(second);
    const sent = requests[1];
    expect(sent.method).toBe('PATCH');
    // A setting that is taken away is sent as null, which the platform tells apart from one that is not named.
    expect(JSON.parse(sent.body as string)).toEqual(change);
    const headers = new Headers(sent.headers);
    expect(headers.get('If-Match')).toBe(`"${first.revision}"`);
    expect(headers.get('X-Test-CSRF')).toMatch(/^token-\d+$/);
    expect(headers.has('Authorization')).toBe(false);
  });

  it('sends no change against a revision that is not one, and refuses an answer that is not an account', async () => {
    const { source, requests, fetcher } = withAccount();
    const account = source().account!;
    await expect(account.change('latest', { chosenName: 'Alex' })).rejects.toThrow('Invalid revision');
    expect(requests).toEqual([]);
    const previous = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, request) => new URL(url).pathname === ACCOUNT
      ? Response.json({ ...first, settings: { formats: 'english' } }) : previous(url, request));
    await expect(account.read()).rejects.toThrow('invalid account settings');
  });

  it('says why the platform refused: another page changed the account, a value, or no settings for this account', async () => {
    const { source, state } = withAccount();
    const account = source().account!;
    const refusalOf = async (status: number, code: string) => {
      state.refuse = { status, code };
      return accountRefusal(await account.change(first.revision, { chosenName: 'Alex' }).catch((error: unknown) => error));
    };
    expect(await refusalOf(412, 'account_changed')).toBe('changed');
    expect(await refusalOf(400, 'invalid_request')).toBe('invalid');
    expect(await refusalOf(404, 'not_found')).toBe('none');
    state.refuse = { status: 404, code: 'not_found' };
    expect(accountRefusal(await account.read().catch((error: unknown) => error))).toBe('none');
  });
});

describe('the models that the account can open (Req 2.7, PD-27)', () => {
  const WORKSPACES = API + '/tenants/team/workspaces';
  const model = (id: string, workspaceId: string, names?: object[]) =>
    ({ id, workspaceId, modelIri: `https://example.test/${id}/model`, ...(names ? { names } : {}) });

  /** Adds three workspaces to the platform's answers and records the requests for them. The archive has no model. */
  function serveWorkspaces(fetcher: ReturnType<typeof prepare>['fetcher']) {
    const answers: Record<string, unknown> = {
      [WORKSPACES]: { workspaces: [
        { id: 'sales', name: 'Sales', role: 'viewer', reviewPolicy: 'four-eyes' },
        { id: 'archive', name: 'Archive', role: 'viewer', reviewPolicy: 'optional' },
        { id: 'architecture', name: 'Shop architecture', role: 'editor', reviewPolicy: 'optional' },
      ] },
      [WORKSPACES + '/sales/models']: { models: [
        model('crm', 'sales', [{ value: 'Kundenverwaltung', language: 'de' }, { value: 'Customer management', language: 'en' }]),
      ] },
      [WORKSPACES + '/archive/models']: { models: [] },
      [WORKSPACES + '/architecture/models']: { models: [model('earlier', 'architecture'), model('shop', 'architecture', [{ value: 'Shop' }])] },
    };
    const previous = fetcher.getMockImplementation()!;
    const requests: { readonly path: string; readonly request: RequestInit }[] = [];
    fetcher.mockImplementation(async (url, request) => {
      const { pathname } = new URL(url);
      if (!pathname.startsWith(WORKSPACES)) return previous(url, request);
      requests.push({ path: pathname, request });
      const answer = answers[pathname];
      return answer instanceof Response ? answer : Response.json(answer);
    });
    return { answers, requests };
  }

  it('lists them by workspace when asked, and marks the one that this source opens', async () => {
    const { fetcher, source } = prepare();
    const { requests } = serveWorkspaces(fetcher);
    const adapter = source();
    await adapter.capabilities();
    await adapter.listModels();
    // Opening the workspace does not wait for the list.
    expect(requests).toEqual([]);

    await expect(adapter.modelChoices!()).resolves.toEqual([
      { id: 'sales', name: 'Sales', models: [{ id: 'crm', label: 'Customer management' }] },
      { id: 'architecture', name: 'Shop architecture', models: [{ id: 'earlier' }, { id: 'shop', label: 'Shop', current: true }] },
    ]);
    expect(requests.map(({ path }) => path).sort()).toEqual([
      WORKSPACES, WORKSPACES + '/architecture/models', WORKSPACES + '/archive/models', WORKSPACES + '/sales/models',
    ]);
    expect(requests.every(({ request }) => request.method === 'GET' && !new Headers(request.headers).has('X-Test-CSRF'))).toBe(true);
    const german = await new PlatformModelSource(config, async () => null, 'de').modelChoices!();
    expect(german[0].models).toEqual([{ id: 'crm', label: 'Kundenverwaltung' }]);
  });

  it('offers the list with the platform\'s sign-in, also under a host limit, and never to a bearer host', () => {
    const { source } = prepare();
    expect(source().modelChoices).toBeDefined();
    expect(source({ access: 'read' }).modelChoices).toBeDefined();
    expect(source({ authentication: 'bearer' }).modelChoices).toBeUndefined();
  });

  it('gives no part of the list when one workspace cannot be read, or when the signed-in account changed', async () => {
    const { fetcher, identity, source } = prepare();
    const { answers } = serveWorkspaces(fetcher);
    const adapter = source();
    answers[WORKSPACES + '/sales/models'] = Response.json({ message: 'The model store is not available.' }, { status: 503 });
    await expect(adapter.modelChoices!()).rejects.toThrow('The model store is not available.');
    answers[WORKSPACES + '/sales/models'] = { models: [model('crm', 'architecture')] };
    await expect(adapter.modelChoices!()).rejects.toThrow('invalid list of models');
    identity.subject = 'another-user';
    await expect(adapter.modelChoices!()).rejects.toThrow(PlatformScopeError);
  });
});

describe("an element's History (Req 7.7, PD-24)", () => {
  const element = 'https://example.test/shop/payments';
  const serves = 'https://example.test/shop/serves-payments';
  const editor = 'oidc-' + 'a'.repeat(64);
  const curator = 'oidc-' + 'c'.repeat(64);
  const program = 'svc-' + 'b'.repeat(64);
  const label = 'http://www.w3.org/2004/02/skos/core#prefLabel';
  // A page as the platform answers it: the graphs of each change are the platform's, and History does not show them.
  const page = () => ({
    versions: [
      { id: 'version-3', parents: ['version-2'], publishedAt: '2026-12-22T10:00:00Z', publishedBy: curator, origin: 'workspace',
        authorId: editor, message: 'Rename Payments', createdAt: '2026-12-22T09:00:00Z', review: 'review-3',
        changes: [{ subject: element, kind: 'element', status: 'changed', graphs: ['semantic'], properties: [label] }] },
      { id: 'version-2', parents: ['version-1', 'version-0'], publishedAt: '2026-12-21T10:00:00Z', publishedBy: curator,
        origin: 'merge', authorId: program, authorName: 'Nightly import',
        changes: [{ subject: serves, kind: 'relationship', status: 'added', graphs: ['semantic', 'model'],
          types: ['https://example.test/onto#Serving'], source: 'https://example.test/shop/web-shop', target: element }] },
    ] as Record<string, unknown>[],
    next: 'version-2' as unknown,
    unrecorded: true,
  });
  const withoutGraphs = (answer: ReturnType<typeof page>) => ({
    ...answer, versions: answer.versions.map(entry => ({
      ...entry, changes: (entry.changes as Record<string, unknown>[]).map(({ graphs: _graphs, ...change }) => change),
    })),
  });

  /** The platform answers the branch's versions with `answer` and records each request's query. */
  function serveVersions(fetcher: ReturnType<typeof prepare>['fetcher'], answer: () => unknown) {
    const previous = fetcher.getMockImplementation()!;
    const asked: URLSearchParams[] = [];
    fetcher.mockImplementation(async (url, request) => {
      const target = new URL(url);
      if (target.pathname !== MODEL + '/branches/' + BRANCH.id + '/versions') return previous(url, request);
      asked.push(target.searchParams);
      return Response.json(answer());
    });
    return asked;
  }

  it('offers History when the editing access says so, also under a host limit, and never to a bearer host', async () => {
    const { access, source } = prepare();
    expect((await source().capabilities()).history).toBe(false);
    Object.assign(access, { history: true });
    expect((await source().capabilities()).history).toBe(true);
    expect((await source({ access: 'propose' }).capabilities()).history).toBe(true);
    expect((await source({ authentication: 'bearer' }).capabilities()).history).toBe(false);
    const bearer = await source({ authentication: 'bearer' }).open(modelRef);
    try { expect(bearer.history).toBeUndefined(); } finally { await bearer.close(); }
    Object.assign(access, { history: 'yes' });
    await expect(source().capabilities()).rejects.toThrow('invalid editing access');
  });

  it("reads a page of the element's History on the open branch, and the page after it", async () => {
    const { fetcher, source } = prepare();
    const asked = serveVersions(fetcher, page);
    const opened = await source().open(modelRef);
    try {
      await expect(opened.history!(element)).resolves.toEqual(withoutGraphs(page()));
      await opened.history!(element, 'version-2');
      expect(asked.map(query => Object.fromEntries(query))).toEqual([{ element }, { element, before: 'version-2' }]);
      await expect(opened.history!(element, '../reviews')).rejects.toThrow('identifier is invalid');
    } finally { await opened.close(); }
  });

  it('refuses a page with a change of another element, an invalid id, or more versions than a page holds', async () => {
    const { fetcher, source } = prepare();
    let answer: unknown;
    serveVersions(fetcher, () => answer);
    const opened = await source().open(modelRef);
    const change = (fields: Record<string, unknown>) => {
      const invalid = page();
      invalid.versions[1] = { ...invalid.versions[1], changes: [{ ...(invalid.versions[1].changes as object[])[0], ...fields }] };
      return invalid;
    };
    try {
      for (const invalid of [
        change({ source: 'https://example.test/shop/hosting', target: 'https://example.test/shop/web-shop' }),
        change({ status: 'renamed' }), change({ types: 'https://example.test/onto#Serving' }),
        { ...page(), next: '../next' }, { ...page(), unrecorded: undefined },
        { ...page(), versions: Array.from({ length: 101 }, (_, index) => ({ id: `version-${index}`, parents: [] })) },
        { ...page(), versions: [{ ...page().versions[0], publishedBy: 'curator' }] },
        { ...page(), versions: [{ ...page().versions[0], parents: ['version-2', 'version-2'] }] },
        { ...page(), versions: [{ ...page().versions[0], recorded: false }] },
        { ...page(), versions: [{ ...page().versions[1], authorName: 'n'.repeat(121) }] },
      ]) {
        answer = invalid;
        await expect(opened.history!(element)).rejects.toThrow('invalid list of versions');
      }
    } finally { await opened.close(); }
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

  it('keeps the name of the program or the person that proposed a review, and refuses a name that is not shown text', async () => {
    const { source, fetcher, review } = prepare();
    const previous = fetcher.getMockImplementation()!;
    const program = { authorId: 'svc-' + 'b'.repeat(64), authorName: 'Nightly import' };
    const summary: Record<string, unknown> = { ...REVIEW, ...program };
    fetcher.mockImplementation(async (url, request) => new URL(url).pathname === MODEL + '/branches/' + BRANCH.id + '/reviews'
      ? Response.json({ reviews: [summary] }) : previous(url, request));
    const opened = await source().open(modelRef);
    try {
      await expect(opened.platform!.reviews!()).resolves.toEqual([summary]);
      review.conflicted = { ...CONFLICT, ...program };
      await expect(opened.platform!.review(CONFLICT.id)).resolves.toMatchObject({ review: program });
      // A person's name has up to 80 characters, which can be 160 UTF-16 units (PD-31).
      const person = { authorId: 'oidc-' + 'c'.repeat(64), authorName: '𐌰'.repeat(80) };
      Object.assign(summary, person);
      await expect(opened.platform!.reviews!()).resolves.toEqual([summary]);
      Object.assign(summary, program);
      for (const name of [' ', 'n'.repeat(121), 7]) {
        summary.authorName = name;
        await expect(opened.platform!.reviews!()).rejects.toThrow('invalid list');
        review.conflicted = { ...CONFLICT, authorId: program.authorId, authorName: name as string };
        await expect(opened.platform!.review(CONFLICT.id)).rejects.toThrow('invalid author name');
      }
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

  it('reads the name of the workspace that the latest editing access names (Req 14.9)', async () => {
    const { source, fetcher, access } = prepare();
    const workspace: Record<string, unknown> = { id: 'architecture', name: 'Shop architecture', role: 'administrator', reviewPolicy: 'optional' };
    const previous = fetcher.getMockImplementation()!;
    const requests: RequestInit[] = [];
    fetcher.mockImplementation(async (url, request) => {
      if (new URL(url).pathname !== API + '/tenants/team/workspaces/architecture') return previous(url, request);
      requests.push(request);
      return Response.json(workspace);
    });
    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      // An earlier platform does not name the workspace, and is not asked for one.
      await expect(opened.platform!.workspaceName!()).rejects.toThrow('identifier is invalid');
      expect(requests).toHaveLength(0);
      Object.assign(access, settings);
      await adapter.capabilities();
      await expect(opened.platform!.workspaceName!()).resolves.toBe('Shop architecture');
      expect(requests.map(request => [request.method, new Headers(request.headers).has('X-Test-CSRF')])).toEqual([['GET', false]]);
      for (const answer of [{ id: 'another' }, { name: ' ' }, { name: 'n'.repeat(121) }, { name: 7 }]) {
        Object.assign(workspace, { id: 'architecture', name: 'Shop architecture' }, answer);
        await expect(opened.platform!.workspaceName!()).rejects.toThrow('different workspace');
      }
    } finally { await opened.close(); }
    // A host that limits the element's access, and a bearer host, have no Administration of a workspace.
    for (const limited of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const model = await source(limited).open(modelRef);
      try { expect(model.platform!.workspaceName).toBeUndefined(); } finally { await model.close(); }
    }
  });

  it('lists the workspace\'s models and adds one, with fresh CSRF (Req 14.10)', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, settings, { manageMembers: true });
    const modelsPath = API + '/tenants/team/workspaces/architecture/models';
    const stored = (id: string) => ({ id, workspaceId: 'architecture', modelIri: `https://example.test/${id}/model`, names: [{ value: 'Payments' }] });
    const previous = fetcher.getMockImplementation()!;
    const requests: RequestInit[] = [];
    let answer = () => Response.json(stored('payments'), { status: 201 });
    fetcher.mockImplementation(async (url, request) => {
      if (new URL(url).pathname !== modelsPath) return previous(url, request);
      requests.push(request);
      return request.method === 'GET' ? Response.json({ add: true, models: [stored('shop')] }) : answer();
    });
    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      const models = opened.platform!.models!;
      expect(await models.list()).toEqual({ workspaceId: 'architecture', add: true, manage: false,
        models: [{ id: 'shop', iri: 'https://example.test/shop/model', label: 'Payments' }] });
      const model = { id: 'payments', iri: 'https://example.test/payments/model', label: 'Payments' };
      const request = { id: 'payments', rdf: '# the model', access: 'members' as const };
      expect(await models.add(request)).toEqual({ model, created: true });
      answer = () => Response.json(stored('payments'));
      const set = { id: 'a'.repeat(64), sha256: 'b'.repeat(64) };
      expect(await models.add({ ...request, access: 'self', set })).toEqual({ model, created: false });
      expect(requests.map(({ method }) => method)).toEqual(['GET', 'POST', 'POST']);
      expect(new Headers(requests[0]!.headers).has('X-Test-CSRF')).toBe(false);
      expect(new Headers(requests[1]!.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      expect(requests[1]).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      // The platform refuses a field that it does not know, so the request has these and no others.
      expect(JSON.parse(String(requests[1]!.body))).toEqual(request);
      expect(JSON.parse(String(requests[2]!.body))).toEqual({ ...request, access: 'self', assetBundle: set });

      const findings = [{ severity: 'Violation', message: 'A name is missing.' }];
      answer = () => Response.json({ code: 'validation_failed', message: 'The model breaks a rule.', findings }, { status: 422 });
      await expect(models.add(request)).rejects.toMatchObject({ status: 422, code: 'validation_failed', message: 'The model breaks a rule.', findings });
      answer = () => Response.json(stored('another'), { status: 201 });
      await expect(models.add(request)).rejects.toThrow('a different model');
      const sent = requests.length;
      await expect(models.add({ ...request, id: '../models' })).rejects.toThrow('identifier');
      // Once the account no longer manages the members, nothing is sent.
      Object.assign(access, { manageMembers: false });
      await adapter.capabilities();
      await expect(models.list()).rejects.toThrow('does not administer');
      await expect(models.add(request)).rejects.toThrow('does not administer');
      expect(requests).toHaveLength(sent);
    } finally { await opened.close(); }
    // A host that limits the element's access, and a bearer host, add no models.
    Object.assign(access, { manageMembers: true });
    for (const limit of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const limited = await source(limit).open(modelRef);
      try { expect(limited.platform!.models).toBeUndefined(); } finally { await limited.close(); }
    }
  });

  it('turns editing on for a model of the workspace and removes one, with fresh CSRF (Req 14.11)', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, settings, { manageMembers: true });
    const billing = API + '/tenants/team/workspaces/architecture/models/billing';
    const previous = fetcher.getMockImplementation()!;
    const requests: RequestInit[] = [];
    const enabled = { id: 'billing', workspaceId: 'architecture', modelIri: 'https://example.test/billing/model', editingEnabled: true, requireGraphGrants: true };
    let answer = () => Response.json(enabled);
    fetcher.mockImplementation(async (url, request) => {
      if (new URL(url).pathname !== billing) return previous(url, request);
      requests.push(request);
      return answer();
    });
    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      const models = opened.platform!.models!;
      await models.enableEditing('billing');
      expect(requests[0]).toMatchObject({ method: 'PATCH', mode: 'same-origin', credentials: 'same-origin' });
      expect(new Headers(requests[0]!.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      expect(JSON.parse(String(requests[0]!.body))).toEqual({ editingEnabled: true });
      for (const wrong of [{ ...enabled, id: 'shop' }, { ...enabled, editingEnabled: false }, null]) {
        answer = () => Response.json(wrong);
        await expect(models.enableEditing('billing')).rejects.toThrow('invalid model');
      }
      answer = () => new Response(null, { status: 204 });
      const sent = requests.length;
      await models.remove('billing');
      expect(requests[sent]).toMatchObject({ method: 'DELETE' });
      expect(requests[sent]!.body).toBeUndefined();
      expect(new Headers(requests[sent]!.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      answer = () => Response.json({ code: 'last_model', message: 'Add another model first.' }, { status: 409 });
      await expect(models.remove('billing')).rejects.toMatchObject({ status: 409, code: 'last_model', message: 'Add another model first.' });
      const before = requests.length;
      await expect(models.remove('../members')).rejects.toThrow('identifier');
      await expect(models.enableEditing('')).rejects.toThrow('identifier');
      // Once the account no longer manages the members, nothing is sent.
      Object.assign(access, { manageMembers: false });
      await adapter.capabilities();
      await expect(models.remove('billing')).rejects.toThrow('does not administer');
      await expect(models.enableEditing('billing')).rejects.toThrow('does not administer');
      expect(requests).toHaveLength(before);
    } finally { await opened.close(); }
  });

  it('reads and changes workspace members against the list revision, with fresh CSRF (Req 14.4)', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, settings, { manageMembers: true });
    const membersPath = API + '/tenants/team/workspaces/architecture/members';
    const member = 'oidc-' + '1'.repeat(64);
    const list = (revision: string) => ({
      revision: revision.repeat(64), models: [{ id: 'shop', editingEnabled: true, requireGraphGrants: true }],
      members: [{ id: member, issuer: 'https://identity.example.test', subject: 'curator', self: false, role: 'curator', grants: [] }],
    });
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    let refuse = 0;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.startsWith(membersPath)) return previous(url, request);
      requests.push({ path, request });
      if (refuse) return Response.json({ code: 'members_changed', message: 'The workspace members changed.' }, { status: refuse });
      return Response.json(list(request.method === 'GET' ? 'a' : 'b'));
    });
    const adapter = source();
    expect(await adapter.capabilities()).toMatchObject({ administer: true, manageMembers: true, reviewSettings: { manage: true } });
    // A host that limits the session to reading or proposing does not offer member management.
    expect(await source({ access: 'propose' }).capabilities()).toMatchObject({ administer: false });
    expect((await source({ access: 'propose' }).capabilities()).manageMembers).toBeUndefined();
    const opened = await adapter.open(modelRef);
    try {
      const members = opened.platform!.members!;
      const shown = await members.list();
      expect(shown.revision).toBe('a'.repeat(64));
      const settingsOf = { role: 'editor' as const, grants: [{ modelId: 'shop', readRoles: ['model' as const], writeRoles: [] }] };
      expect((await members.add(shown.revision, 'google-oauth2|42', settingsOf)).revision).toBe('b'.repeat(64));
      await members.update(shown.revision, member, settingsOf);
      await members.remove(shown.revision, member);
      const [read, add, update, remove] = requests;
      expect(read!.request.method).toBe('GET');
      expect(new Headers(read!.request.headers).has('X-Test-CSRF')).toBe(false);
      expect([add, update, remove].map(sent => [sent!.request.method, sent!.path])).toEqual([
        ['POST', membersPath], ['PUT', `${membersPath}/${member}`], ['DELETE', `${membersPath}/${member}`],
      ]);
      for (const sent of [add, update, remove]) {
        const headers = new Headers(sent!.request.headers);
        expect(headers.get('If-Match')).toBe(`"${'a'.repeat(64)}"`);
        expect(headers.get('X-Test-CSRF')).toMatch(/^token-/);
        expect(sent!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      }
      expect(JSON.parse(String(add!.request.body))).toEqual({ subject: 'google-oauth2|42', ...settingsOf });
      expect(JSON.parse(String(update!.request.body))).toEqual(settingsOf);
      expect(remove!.request.body).toBeUndefined();
      await expect(members.remove('stale', member)).rejects.toThrow('revision');
      await expect(members.remove(shown.revision, '../members')).rejects.toThrow('identifier');
      expect(requests).toHaveLength(4);
      refuse = 412;
      await expect(members.remove(shown.revision, member)).rejects.toMatchObject({ status: 412, message: 'The workspace members changed.' });
    } finally { await opened.close(); }
    // Without the capability the member API refuses before any request. Once the account's access says it
    // manages members, the model already open serves the list, with no reopening; and refuses again after.
    refuse = 0;
    Object.assign(access, { manageMembers: false });
    const later = source();
    expect((await later.capabilities()).manageMembers).toBeUndefined();
    const other = await later.open(modelRef);
    try {
      const sent = requests.length;
      await expect(other.platform!.members!.list()).rejects.toThrow('does not manage the members');
      await expect(other.platform!.members!.remove('a'.repeat(64), member)).rejects.toThrow('does not manage the members');
      expect(requests).toHaveLength(sent);
      Object.assign(access, { manageMembers: true });
      expect(await later.capabilities()).toMatchObject({ administer: true, manageMembers: true });
      await expect(other.platform!.members!.list()).resolves.toMatchObject({ revision: 'a'.repeat(64) });
      Object.assign(access, { manageMembers: false });
      await later.capabilities();
      await expect(other.platform!.members!.list()).rejects.toThrow('does not manage the members');
      expect(requests).toHaveLength(sent + 1);
    } finally { await other.close(); }
    // A host that limits the element's access, and a bearer host, get no member API at all.
    Object.assign(access, { manageMembers: true });
    for (const settings of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const limited = await source(settings).open(modelRef);
      try { expect(limited.platform!.members).toBeUndefined(); } finally { await limited.close(); }
    }
  });

  it('invites an address, forms the link once from the API base and revokes the invitation (Req 14.4)', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, settings, { manageMembers: true });
    const membersPath = API + '/tenants/team/workspaces/architecture/members';
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const token = 'T'.repeat(42) + '_';
    const settingsOf = { role: 'editor' as const, grants: [{ modelId: 'shop', readRoles: ['model' as const], writeRoles: [] }] };
    const invited = { id, email: 'Invitee@Example.test', ...settingsOf, createdAt: '2026-12-10T10:00:00Z', expiresAt: '2026-12-17T10:00:00Z' };
    const list = (revision: string, invitations?: unknown[]) => ({
      revision: revision.repeat(64), models: [{ id: 'shop', editingEnabled: true, requireGraphGrants: true }],
      members: [{ id: 'oidc-' + '1'.repeat(64), issuer: 'https://identity.example.test', subject: 'admin', self: true,
        role: 'administrator', grants: [], email: 'admin@example.test', lastSignInAt: '2026-12-10T09:00:00Z' }],
      ...(invitations ? { invitations } : {}),
    });
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    let created: unknown = { id, token, expiresAt: invited.expiresAt };
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.startsWith(membersPath)) return previous(url, request);
      requests.push({ path, request });
      if (request.method === 'POST') return Response.json({ ...list('b', [invited]), created }, { status: 201 });
      return Response.json(list(request.method === 'GET' ? 'a' : 'c', []));
    });
    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      const members = opened.platform!.members!;
      const shown = await members.list();
      expect(shown.members[0]).toMatchObject({ email: 'admin@example.test', lastSignInAt: '2026-12-10T09:00:00Z' });
      const { directory, invitation } = await members.invite(shown.revision, 'invitee@example.test', settingsOf);
      // The platform's page sits beside its API: /platform/api/v1/ → /platform/invitations/.
      expect(invitation).toEqual({ id, email: 'Invitee@Example.test', expiresAt: invited.expiresAt,
        link: `${location.origin}/platform/invitations/${token}` });
      expect(directory).not.toHaveProperty('created');
      expect(directory.invitations).toEqual([invited]);
      expect((await members.revokeInvitation(directory.revision, id)).invitations).toEqual([]);
      await expect(members.revokeInvitation(directory.revision, '../members')).rejects.toThrow('identifier');
      const [, invite, revoke] = requests;
      expect([invite, revoke].map(sent => [sent!.request.method, sent!.path])).toEqual([
        ['POST', `${membersPath}/invitations`], ['DELETE', `${membersPath}/invitations/${id}`],
      ]);
      expect(JSON.parse(String(invite!.request.body))).toEqual({ email: 'invitee@example.test', ...settingsOf });
      for (const [sent, revision] of [[invite, 'a'], [revoke, 'b']] as const) {
        const headers = new Headers(sent!.request.headers);
        expect(headers.get('If-Match')).toBe(`"${revision.repeat(64)}"`);
        expect(headers.get('X-Test-CSRF')).toMatch(/^token-/);
      }
      // A link is shown only for the token of the invitation the platform lists.
      for (const invalid of [undefined, { id, token: 'short', expiresAt: invited.expiresAt },
        { id: '1f8fad5b-d9cb-469f-a165-70867728950e', token, expiresAt: invited.expiresAt }, { id, token, expiresAt: '2027-01-01T00:00:00Z' }]) {
        created = invalid;
        await expect(members.invite(shown.revision, 'invitee@example.test', settingsOf)).rejects.toThrow('invalid invitation');
      }
      created = { id, token, expiresAt: invited.expiresAt };
      await expect(members.invite(shown.revision, 'other@example.test', settingsOf)).rejects.toThrow('invalid invitation');
    } finally { await opened.close(); }

    // A list without invitations comes from a platform that offers none; invalid entries are refused.
    expect(readMemberDirectory(list('a') as MemberDirectory).invitations).toBeUndefined();
    for (const invitations of [[{ ...invited, id: 'invitation-1' }], [{ ...invited, email: 'two words@example.test' }],
      [{ ...invited, expiresAt: 'later' }], [invited, invited], [{ ...invited, grants: [{ modelId: 'other', readRoles: [], writeRoles: [] }] }]])
      expect(() => readMemberDirectory(list('a', invitations) as MemberDirectory)).toThrow('invalid workspace member list');
    expect(() => readMemberDirectory({ ...list('a'), members: [{ ...list('a').members[0], lastSignInAt: 'yesterday' }] } as MemberDirectory))
      .toThrow('invalid workspace member list');

    // The link is formed only from an API at …/api/v1/.
    expect(invitationLinkBase(new URL('https://host.example.test/api/v1/'))).toBe('https://host.example.test/invitations/');
    expect(invitationLinkBase(new URL('https://host.example.test/platform/api/v1/'))).toBe('https://host.example.test/platform/invitations/');
    expect(invitationLinkBase(new URL('https://host.example.test/platform/editing/'))).toBeUndefined();
  });

  it('reads and changes service principals against the list revision, and shows a key only as the list holds it (Req 14.8)', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, settings, { manageServicePrincipals: true });
    const path = API + '/tenants/team/workspaces/architecture/service-principals';
    const principal = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const keyId = '1f8fad5b-d9cb-469f-a165-70867728950e';
    const key = 'lask_' + 'K'.repeat(39) + 'AbCd';
    const all = ['model', 'semantic', 'views', 'provenance'] as const;
    const settingsOf = { name: 'Nightly import', role: 'editor' as const, grants: [{ modelId: 'shop', readRoles: [...all], writeRoles: [...all] }] };
    const listedKey = {
      id: keyId, hint: 'lask_\u2026AbCd', createdAt: '2026-12-18T10:00:00Z', createdBy: 'oidc-' + '1'.repeat(64), expiresAt: '2027-03-18T10:00:00Z',
    };
    const listed = (revision: string) => ({
      revision: revision.repeat(64), models: [{ id: 'shop', editingEnabled: true, requireGraphGrants: true }],
      servicePrincipals: [{ id: principal, ...settingsOf, actorId: 'svc-' + '2'.repeat(64), createdAt: '2026-12-18T10:00:00Z',
        createdBy: 'oidc-' + '1'.repeat(64), keys: [listedKey] }],
    });
    const issued = { servicePrincipalId: principal, keyId, key, expiresAt: listedKey.expiresAt };
    let created: unknown = issued;
    let refuse = 0;
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    fetcher.mockImplementation(async (url, request) => {
      const at = new URL(url).pathname;
      if (!at.startsWith(path)) return previous(url, request);
      requests.push({ path: at, request });
      if (refuse) return Response.json({ code: 'service_principals_changed', message: 'The service principals changed.' }, { status: refuse });
      if (request.method === 'POST') return Response.json({ ...listed('b'), created }, { status: 201 });
      return Response.json(listed(request.method === 'GET' ? 'a' : 'c'));
    });
    const adapter = source();
    expect(await adapter.capabilities()).toMatchObject({ administer: true, manageServicePrincipals: true });
    // A host that limits the session to reading or proposing does not offer them.
    expect((await source({ access: 'propose' }).capabilities()).manageServicePrincipals).toBeUndefined();
    const opened = await adapter.open(modelRef);
    try {
      const principals = opened.platform!.servicePrincipals!;
      const shown = await principals.list();
      expect(shown.revision).toBe('a'.repeat(64));
      const made = await principals.create(shown.revision, settingsOf, 90);
      expect(made.key).toEqual(issued);
      expect(made.directory).not.toHaveProperty('created');
      expect((await principals.issueKey(shown.revision, principal, 30)).key).toEqual(issued);
      await principals.update(shown.revision, principal, settingsOf);
      await principals.revokeKey(shown.revision, principal, keyId);
      await principals.remove(shown.revision, principal);
      const [read, create, issue, update, revoke, remove] = requests;
      expect(read!.request.method).toBe('GET');
      expect(new Headers(read!.request.headers).has('X-Test-CSRF')).toBe(false);
      expect([create, issue, update, revoke, remove].map(sent => [sent!.request.method, sent!.path])).toEqual([
        ['POST', path], ['POST', `${path}/${principal}/keys`], ['PUT', `${path}/${principal}`],
        ['DELETE', `${path}/${principal}/keys/${keyId}`], ['DELETE', `${path}/${principal}`],
      ]);
      for (const sent of [create, issue, update, revoke, remove]) {
        const headers = new Headers(sent!.request.headers);
        expect(headers.get('If-Match')).toBe(`"${'a'.repeat(64)}"`);
        expect(headers.get('X-Test-CSRF')).toMatch(/^token-/);
        expect(headers.has('Authorization')).toBe(false);
        expect(sent!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      }
      expect(JSON.parse(String(create!.request.body))).toEqual({ ...settingsOf, keyLifetimeDays: 90 });
      expect(JSON.parse(String(issue!.request.body))).toEqual({ lifetimeDays: 30 });
      expect(JSON.parse(String(update!.request.body))).toEqual(settingsOf);
      expect([revoke!.request.body, remove!.request.body]).toEqual([undefined, undefined]);
      // Arguments are checked before any request.
      const sent = requests.length;
      await expect(principals.remove('stale', principal)).rejects.toThrow('revision');
      await expect(principals.remove(shown.revision, '../members')).rejects.toThrow('identifier');
      await expect(principals.revokeKey(shown.revision, principal, '../keys')).rejects.toThrow('identifier');
      await expect(principals.issueKey(shown.revision, principal, 7 as never)).rejects.toThrow('30, 90 or 365');
      expect(requests).toHaveLength(sent);
      // A key is shown only as the list after its change holds it: its service principal, its expiry, its last characters.
      for (const invalid of [undefined, { ...issued, key: 'lask_short' }, { ...issued, key: 'lask_' + 'K'.repeat(39) + 'WxYz' },
        { ...issued, keyId: '2f8fad5b-d9cb-469f-a165-70867728950e' }, { ...issued, expiresAt: '2027-01-01T00:00:00Z' }]) {
        created = invalid;
        await expect(principals.issueKey(shown.revision, principal, 90)).rejects.toThrow('invalid key');
      }
      created = issued;
      await expect(principals.issueKey(shown.revision, '3f8fad5b-d9cb-469f-a165-70867728950e', 90)).rejects.toThrow('invalid key');
      await expect(principals.create(shown.revision, { ...settingsOf, name: 'Another program' }, 90)).rejects.toThrow('invalid key');
      refuse = 412;
      await expect(principals.remove(shown.revision, principal)).rejects.toMatchObject({ status: 412 });
    } finally { await opened.close(); }
    // Without the capability the API refuses before any request; once the access says so, the open model serves it.
    refuse = 0;
    Object.assign(access, { manageServicePrincipals: false });
    const later = source();
    expect((await later.capabilities()).manageServicePrincipals).toBeUndefined();
    const other = await later.open(modelRef);
    try {
      const sent = requests.length;
      await expect(other.platform!.servicePrincipals!.list()).rejects.toThrow('does not manage the service principals');
      expect(requests).toHaveLength(sent);
      Object.assign(access, { manageServicePrincipals: true });
      expect(await later.capabilities()).toMatchObject({ administer: true, manageServicePrincipals: true });
      await expect(other.platform!.servicePrincipals!.list()).resolves.toMatchObject({ revision: 'a'.repeat(64) });
    } finally { await other.close(); }
    // A host that limits the element's access, and a bearer host, get no service principal API at all.
    for (const limit of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const limited = await source(limit).open(modelRef);
      try { expect(limited.platform!.servicePrincipals).toBeUndefined(); } finally { await limited.close(); }
    }
  });

  it('creates a branch at the open version and drives the Git binding of the open branch (Req 9.10)', async () => {
    const { source, fetcher, access } = prepare();
    const commit = 'c'.repeat(40);
    const shown = {
      branchId: BRANCH.id, headVersion: VERSION.id, delivered: false, startsWorkingRef: true, modelFile: 'model.trig',
      publicationRepository: 'ssh://git@forge.example.test/team/shop-published.git', publicationRef: 'refs/heads/published/main',
      workingRepository: 'ssh://git@forge.example.test/team/shop-work.git', workingRef: 'refs/heads/work/main',
      workingState: 'absent' as string, publishedCommit: undefined as string | undefined, workingCommit: undefined as string | undefined,
    };
    const submitted = { ...REVIEW, id: 'git-review', state: 'blocked', origin: 'la-gram' };
    const posts: { path: string; request: RequestInit }[] = [];
    const previous = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (request.method === 'POST') posts.push({ path, request });
      if (path === MODEL + '/branches' && request.method === 'POST')
        return Response.json({ id: 'work-branch', modelId: 'shop', headVersion: VERSION.id, name: created.name });
      if (path === MODEL + '/branches/main-branch/git' && request.method === 'GET') return Response.json(shown);
      if (path === MODEL + '/branches/main-branch/git-publication') {
        Object.assign(shown, { delivered: true, publishedCommit: commit, workingCommit: commit, workingState: 'current' });
        return Response.json({ versionId: receipt.versionId, gitCommit: commit });
      }
      if (path === MODEL + '/branches/main-branch/git') return Response.json(submitted);
      if (path === MODEL + '/reviews/git-review') return Response.json(submitted);
      return previous(url, request);
    });
    const created = { name: 'diagram-work' };
    const receipt = { versionId: VERSION.id };
    const body = (index: number) => JSON.parse(String(posts[index]!.request.body));

    // A model without a binding, a host that limits the element, and a viewer get no Git controls.
    const plain = await source().open(modelRef);
    expect(plain.platform!.git).toBeUndefined();
    await plain.close();
    Object.assign(access, { git: { deliver: true, submit: true } });
    const limited = source({ access: 'propose' });
    await limited.capabilities();
    const narrowed = await limited.open(modelRef);
    expect(narrowed.platform!.git).toBeUndefined();
    await narrowed.close();
    Object.assign(access, { git: { deliver: false, submit: false } });
    const reader = source();
    await reader.capabilities();
    const read = await reader.open(modelRef);
    expect(read.platform!.git).toBeUndefined();
    await read.close();
    Object.assign(access, { git: { deliver: true } });
    await expect(source().capabilities()).rejects.toThrow('invalid editing access');

    Object.assign(access, { git: { deliver: true, submit: true } });
    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      const git = opened.platform!.git!;
      expect(git).toMatchObject({ canDeliver: true, canSubmit: true });
      await expect(opened.platform!.createBranch!('diagram-work')).resolves.toMatchObject({ id: 'work-branch', name: 'diagram-work' });
      expect(posts[0]!.path).toBe(MODEL + '/branches');
      expect(body(0)).toEqual({ name: 'diagram-work', fromVersion: VERSION.id });
      expect(new Headers(posts[0]!.request.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      created.name = 'another-name';
      await expect(opened.platform!.createBranch!('diagram-work')).rejects.toThrow('different branch');

      const absent = await git.status();
      expect(absent).toMatchObject({ workingState: 'absent', delivered: false });
      await expect(git.submit(absent)).rejects.toThrow('Read the Git status');

      const delivered = await git.deliver();
      expect(delivered).toMatchObject({ delivered: true, publishedCommit: commit, workingState: 'current' });
      expect(posts[2]!.path).toBe(MODEL + '/branches/main-branch/git-publication');
      expect(body(2)).toEqual({ expectedHeadVersion: VERSION.id });
      // A receipt for another version, or a publication branch at another commit, is not a delivery.
      receipt.versionId = 'other';
      await expect(git.deliver()).rejects.toThrow('did not confirm');
      receipt.versionId = VERSION.id;

      const ahead = { ...delivered, workingCommit: 'd'.repeat(40), workingState: 'ahead' as const };
      await expect(git.submit({ ...ahead, headVersion: 'earlier' })).rejects.toThrow('Read the Git status');
      await expect(git.submit(ahead)).resolves.toEqual({ review: submitted });
      expect(posts.at(-1)!.path).toBe(MODEL + '/branches/main-branch/git');
      expect(body(posts.length - 1)).toEqual({ expectedHeadVersion: VERSION.id, gitCommit: 'd'.repeat(40) });

      shown.workingRef = 'refs/heads/main';
      await expect(git.status()).rejects.toThrow('invalid Git status');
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

describe('shared report definitions', () => {
  it('reads, shares and removes definitions against the list revision, with fresh CSRF (Req 12.15)', async () => {
    const { source, fetcher, access } = prepare();
    const reportsPath = MODEL + '/report-definitions';
    const definition = { kind: 'question' as const, iri: 'https://example.test/questions#unviewed', bindings: { view: '', focus: 'urn:a' }, tableOnly: false };
    const report = { name: 'Unviewed elements', assets: 'c'.repeat(64), definition };
    const first = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const second = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    // The platform's store returns a record's settings in its own order.
    const shared = (id: string, over: Record<string, unknown> = {}) => ({
      id, name: report.name, assets: report.assets,
      definition: { tableOnly: false, bindings: { focus: 'urn:a', view: '' }, kind: 'question', iri: definition.iri },
      authorId: 'oidc-' + '1'.repeat(64), own: true, createdAt: '2026-12-11T09:00:00Z', ...over,
    });
    const other = shared(first, { name: 'Heat map', own: false, definition: { kind: 'heatmap', metric: 'cost' } });
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    let created: Record<string, unknown> = shared(second);
    let refuse: { status: number; code: string } | undefined;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.startsWith(reportsPath)) return previous(url, request);
      requests.push({ path, request });
      if (refuse) return Response.json({ code: refuse.code, message: 'Refused.' }, { status: refuse.status });
      if (request.method === 'POST')
        return Response.json({ revision: 'b'.repeat(64), definitions: [other, created], created: second }, { status: 201 });
      return Response.json({ revision: 'a'.repeat(64), definitions: [other] });
    });

    // The list is offered where the platform names it for the account, and never under a host's access limit.
    const adapter = source();
    expect((await adapter.capabilities()).sharedReports).toBeUndefined();
    Object.assign(access, { reportDefinitions: { add: true, manage: false } });
    expect((await adapter.capabilities()).sharedReports).toEqual({ add: true, manage: false });
    expect((await source({ access: 'propose' }).capabilities()).sharedReports).toBeUndefined();
    Object.assign(access, { reportDefinitions: { add: 'yes', manage: false } });
    await expect(adapter.capabilities()).rejects.toThrow('invalid editing access');
    Object.assign(access, { reportDefinitions: null });
    await expect(adapter.capabilities()).rejects.toThrow('invalid editing access');
    Object.assign(access, { reportDefinitions: { add: true, manage: false } });

    const opened = await adapter.open(modelRef);
    try {
      const reports = opened.platform!.sharedReports!;
      const shown = await reports.list();
      expect(shown.revision).toBe('a'.repeat(64));
      // A record of a kind this workspace does not know is listed, without a definition to open.
      expect(shown.reports).toEqual([{ id: first, name: 'Heat map', assets: report.assets, own: false,
        authorId: other.authorId, createdAt: other.createdAt }]);

      const added = await reports.add(shown.revision, report);
      expect(added.list.revision).toBe('b'.repeat(64));
      expect(added.created).toMatchObject({ id: second, name: report.name, own: true, definition });
      const removed = await reports.remove(added.list.revision, first);
      expect(removed.revision).toBe('a'.repeat(64));

      const [read, add, remove] = requests;
      expect([read, add, remove].map(sent => [sent!.request.method, sent!.path])).toEqual([
        ['GET', reportsPath], ['POST', reportsPath], ['DELETE', `${reportsPath}/${first}`],
      ]);
      expect(new Headers(read!.request.headers).has('X-Test-CSRF')).toBe(false);
      expect(new Headers(read!.request.headers).has('If-Match')).toBe(false);
      expect(new Headers(add!.request.headers).get('If-Match')).toBe(`"${'a'.repeat(64)}"`);
      expect(new Headers(remove!.request.headers).get('If-Match')).toBe(`"${'b'.repeat(64)}"`);
      for (const sent of [add, remove]) {
        expect(new Headers(sent!.request.headers).get('X-Test-CSRF')).toMatch(/^token-/);
        expect(sent!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      }
      expect(JSON.parse(String(add!.request.body))).toEqual(report);
      expect(remove!.request.body).toBeUndefined();

      // What members open has to be what was shared: this account's record, with this name, asset set and settings.
      for (const different of [
        shared(second, { name: 'Unviewed' }), shared(second, { assets: 'd'.repeat(64) }), shared(second, { own: false }),
        shared(second, { definition: { ...definition, tableOnly: true } }),
        shared(second, { definition: { ...definition, bindings: { view: '' } } }),
        shared(second, { definition: { kind: 'heatmap', metric: 'cost' } }), shared('11111111-2222-4333-8444-555555555555'),
      ]) {
        created = different;
        await expect(reports.add(shown.revision, report), JSON.stringify(different)).rejects.toThrow('different shared report definition');
      }
      created = shared(second);

      // A refused argument sends nothing.
      const sent = requests.length;
      await expect(reports.add('stale', report)).rejects.toThrow('revision');
      await expect(reports.remove('stale', first)).rejects.toThrow('revision');
      await expect(reports.remove(shown.revision, '../report-definitions')).rejects.toThrow('identifier');
      await expect(reports.remove(shown.revision, first.toUpperCase())).rejects.toThrow('identifier');
      expect(requests).toHaveLength(sent);

      // The platform's refusal keeps its status and code, which say what the workspace does next.
      for (const [status, code, refusal] of [[412, 'report_definitions_changed', 'changed'], [409, 'report_definition_exists', 'exists'],
        [409, 'report_definition_limit', 'limit'], [403, 'forbidden', 'forbidden'], [404, 'not_found', 'gone'],
        [400, 'invalid_request', 'invalid']] as const) {
        refuse = { status, code };
        const failure = await reports.add(shown.revision, report).catch((error: unknown) => error);
        expect(failure).toMatchObject({ status, code, message: 'Refused.' });
        expect(sharedReportRefusal(failure)).toBe(refusal);
        expect(isPlatformAccessLost(failure)).toBe(false);
      }
      refuse = undefined;
    } finally { await opened.close(); }

    // A host that limits the element's access, a bearer host and a graph-scoped session get no shared list at all.
    for (const settings of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const limited = await source(settings).open(modelRef);
      try { expect(limited.platform!.sharedReports).toBeUndefined(); } finally { await limited.close(); }
    }
  });

  it('offers no shared list to a graph-scoped session', async () => {
    const projection = { ...VERSION, complete: false, graphs: VERSION.graphs.slice(0, 1), sha256: sha(MODEL_QUAD) };
    const { source } = prepare(projection, MODEL_QUAD);
    const opened = await source().open(modelRef);
    try {
      expect(opened.platform!.visibleGraphRoles).toEqual(['model']);
      expect(opened.platform!.sharedReports).toBeUndefined();
    } finally { await opened.close(); }
  });
});

describe('searches of the model', () => {
  it('reads, keeps, changes, marks and removes searches against their revision, with fresh CSRF (Req 6.7, PD-32)', async () => {
    const { source, fetcher, access } = prepare();
    const searchesPath = MODEL + '/searches';
    const definition = { kind: 'inventory', version: 1, search: 'order', columns: { order: ['name', 'type'] } };
    const search = { name: 'Orders', description: 'For the order desk', definition };
    const first = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const second = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const [earlier, later, latest] = ['a', 'b', 'c'].map(digit => digit.repeat(64));
    // The platform's store returns the fields of a definition in its own order.
    const kept = (id: string, over: Record<string, unknown> = {}) => ({
      id, revision: earlier, ...search,
      definition: { columns: { order: ['name', 'type'] }, search: 'order', version: 1, kind: 'inventory' },
      shared: false, own: true, authorId: 'oidc-' + '1'.repeat(64), authorName: 'Ada Example', favourite: false,
      opensFirst: false, createdAt: '2027-01-02T09:00:00Z', changedAt: '2027-01-02T09:00:00Z', ...over,
    });
    const other = kept(first, { name: 'Matrix', description: undefined, shared: true, own: false, definition: { kind: 'matrix', rows: [] } });
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    let created: Record<string, unknown> = kept(second);
    let changed: Record<string, unknown> | undefined = kept(second, { revision: later, name: 'Order list' });
    let refuse: { status: number; code: string; search?: unknown } | undefined;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.startsWith(searchesPath)) return previous(url, request);
      requests.push({ path, request });
      if (refuse) {
        const { status, ...said } = refuse;
        return Response.json({ ...said, message: 'Refused.' }, { status });
      }
      if (request.method === 'GET') return Response.json({ searches: [other, kept(second)] });
      if (request.method === 'POST') return Response.json(created, { status: 201 });
      if (request.method === 'PATCH' && changed) return Response.json(changed);
      return new Response(null, { status: 204 });
    });

    // The searches are offered where the platform names them for the account, and never under a host's access limit.
    const adapter = source();
    expect((await adapter.capabilities()).searches).toBeUndefined();
    Object.assign(access, { searches: { add: true, share: true, manage: false } });
    expect((await adapter.capabilities()).searches).toEqual({ add: true, share: true, manage: false });
    expect((await source({ access: 'propose' }).capabilities()).searches).toBeUndefined();
    for (const invalid of [{ add: 'yes', share: true, manage: false }, { add: true, manage: false }, null]) {
      Object.assign(access, { searches: invalid });
      await expect(adapter.capabilities(), JSON.stringify(invalid)).rejects.toThrow('invalid editing access');
    }
    Object.assign(access, { searches: { add: true, share: true, manage: false } });

    const opened = await adapter.open(modelRef);
    try {
      const searches = opened.platform!.searches!;
      // Whoever opens a search reads its definition. A search of a kind that this workspace does not know is listed.
      expect(await searches.list()).toEqual([
        { id: first, revision: earlier, name: 'Matrix', definition: { kind: 'matrix', rows: [] }, shared: true, own: false,
          authorId: other.authorId, authorName: 'Ada Example', favourite: false, opensFirst: false,
          createdAt: other.createdAt, changedAt: other.changedAt },
        { ...kept(second), definition },
      ]);

      expect(await searches.add(search)).toMatchObject({ id: second, revision: earlier, own: true, shared: false, definition });
      expect(await searches.change(second, earlier, { name: 'Order list', description: null }))
        .toMatchObject({ id: second, revision: later, name: 'Order list' });
      // The platform answers without a search when the account no longer sees it.
      changed = undefined;
      expect(await searches.change(first, earlier, { shared: false })).toBeUndefined();
      await searches.mark(second, 'favourite', true);
      await searches.mark(second, 'favourite', false);
      await searches.mark(second, 'opensFirst', true);
      await searches.mark(second, 'opensFirst', false);
      await searches.remove(second, later);

      const one = `${searchesPath}/${second}`;
      expect(requests.map(sent => [sent.request.method, sent.path])).toEqual([
        ['GET', searchesPath], ['POST', searchesPath], ['PATCH', one], ['PATCH', `${searchesPath}/${first}`],
        ['PUT', one + '/favourite'], ['DELETE', one + '/favourite'], ['PUT', one + '/opens-first'], ['DELETE', one + '/opens-first'],
        ['DELETE', one],
      ]);
      const [read, add, rename, unshare, ...rest] = requests;
      const remove = rest.pop()!;
      const sentHeaders = (sent: { request: RequestInit }) => new Headers(sent.request.headers);
      expect(sentHeaders(read!).has('X-Test-CSRF')).toBe(false);
      // A change names the revision that it was prepared against. A new search and a mark have none to name.
      expect([read, add, ...rest].map(sent => sentHeaders(sent!).get('If-Match'))).toEqual([null, null, null, null, null, null]);
      expect([rename, unshare, remove].map(sent => sentHeaders(sent!).get('If-Match'))).toEqual([`"${earlier}"`, `"${earlier}"`, `"${later}"`]);
      for (const sent of [add, rename, unshare, ...rest, remove]) {
        expect(sentHeaders(sent!).get('X-Test-CSRF')).toMatch(/^token-/);
        expect(sent!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      }
      expect(JSON.parse(String(add!.request.body))).toEqual(search);
      expect(JSON.parse(String(rename!.request.body))).toEqual({ name: 'Order list', description: null });
      expect(JSON.parse(String(unshare!.request.body))).toEqual({ shared: false });
      expect([...rest, remove].map(sent => sent.request.body)).toEqual([undefined, undefined, undefined, undefined, undefined]);

      // What the account keeps has to be what it sent: its own search, with this name, description, definition and sharing.
      for (const different of [
        kept(second, { name: 'Order' }), kept(second, { description: 'For another desk' }), kept(second, { description: undefined }),
        kept(second, { shared: true }), kept(second, { shared: true, own: false }),
        kept(second, { definition: { ...definition, search: 'invoice' } }), kept(second, { definition: { kind: 'matrix', rows: [] } }),
      ]) {
        created = different;
        await expect(searches.add(search), JSON.stringify(different)).rejects.toThrow('different search');
      }
      // A search that the account shares from the start is its own as well.
      created = kept(second, { shared: true });
      expect(await searches.add({ ...search, shared: true })).toMatchObject({ id: second, shared: true, own: true });
      created = kept(second, { shared: true, own: false });
      await expect(searches.add({ ...search, shared: true })).rejects.toThrow('different search');
      // An answer that is not a search as the contract has it is refused as a whole.
      for (const invalid of [kept('not-an-identifier'), kept(second, { revision: 'stale' }), kept(second, { definition: [] })]) {
        created = invalid;
        await expect(searches.add(search), JSON.stringify(invalid)).rejects.toThrow('invalid search');
      }
      created = kept(second);
      changed = kept(first, { shared: true, own: false });
      await expect(searches.change(second, earlier, { name: 'Order list' })).rejects.toThrow('different search');
      changed = kept(second, { revision: 'stale' });
      await expect(searches.change(second, earlier, { name: 'Order list' })).rejects.toThrow('invalid search');

      // A refused argument sends nothing.
      const sent = requests.length;
      await expect(searches.change('../searches', earlier, { name: 'Order list' })).rejects.toThrow('identifier');
      await expect(searches.change(second.toUpperCase(), earlier, { name: 'Order list' })).rejects.toThrow('identifier');
      await expect(searches.change(second, 'stale', { name: 'Order list' })).rejects.toThrow('revision');
      await expect(searches.remove(second, `"${earlier}"`)).rejects.toThrow('revision');
      await expect(searches.remove('../searches', earlier)).rejects.toThrow('identifier');
      await expect(searches.mark(second + '/favourite', 'opensFirst', true)).rejects.toThrow('identifier');
      expect(requests).toHaveLength(sent);

      // The platform's refusal keeps its status and code, which say what the workspace does next.
      for (const [status, code, refusal] of [[412, 'search_changed', 'changed'], [409, 'search_exists', 'exists'],
        [409, 'search_limit', 'limit'], [403, 'forbidden', 'forbidden'], [404, 'not_found', 'gone'],
        [400, 'invalid_request', 'invalid']] as const) {
        refuse = { status, code };
        const failure = await searches.change(second, earlier, { name: 'Order list' }).catch((error: unknown) => error);
        expect(failure).toMatchObject({ status, code, message: 'Refused.' });
        expect(searchRefusal(failure)).toBe(refusal);
        expect(changedSearch(failure)).toBeUndefined();
        expect(isPlatformAccessLost(failure)).toBe(false);
      }
      // A change that was prepared against an earlier revision is refused with the search as it is now.
      refuse = { status: 412, code: 'search_changed', search: kept(second, { revision: latest, name: 'Renamed by somebody' }) };
      const stale = await searches.change(second, earlier, { name: 'Order list' }).catch((error: unknown) => error);
      expect(searchRefusal(stale)).toBe('changed');
      expect(changedSearch(stale)).toEqual({ ...kept(second, { revision: latest, name: 'Renamed by somebody' }), definition });
      refuse = { status: 412, code: 'search_changed', search: { id: second, name: 'Renamed by somebody' } };
      expect(changedSearch(await searches.remove(second, earlier).catch((error: unknown) => error))).toBeUndefined();
      refuse = undefined;
    } finally { await opened.close(); }

    // A host that limits the element's access and a bearer host get no searches at all.
    for (const settings of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const limited = await source(settings).open(modelRef);
      try { expect(limited.platform!.searches).toBeUndefined(); } finally { await limited.close(); }
    }
  });

  it('offers no searches to a graph-scoped session', async () => {
    const projection = { ...VERSION, complete: false, graphs: VERSION.graphs.slice(0, 1), sha256: sha(MODEL_QUAD) };
    const { source } = prepare(projection, MODEL_QUAD);
    const opened = await source().open(modelRef);
    try {
      expect(opened.platform!.visibleGraphRoles).toEqual(['model']);
      expect(opened.platform!.searches).toBeUndefined();
    } finally { await opened.close(); }
  });
});

describe('metamodel sets of the workspace', () => {
  it('lists and publishes sets for the workspace the editing access names, with fresh CSRF (Req 14.5)', async () => {
    const { source, fetcher, access } = prepare();
    const setsPath = API + '/tenants/team/workspaces/architecture/asset-bundles';
    const workspace = 'https://platform.example.test/meta/team/architecture/';
    const base = workspace + 'operations/1.0.0/';
    // What a draft holds for each document: only its IRI, its file's name and its text are sent.
    const documents = [
      { iri: base + 'onto#', name: 'operations-onto.ttl', content: '<urn:a> a <urn:b> .\n', address: base + 'onto' },
      { iri: base + 'metamodel#', name: 'operations-metamodel.ttl', content: '# Übersicht\n', address: base + 'metamodel' },
    ];
    const kept = (over: Record<string, unknown> = {}) => ({
      id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: base, revision: 1,
      documents: documents.map(({ iri, name, content }) => ({ iri, path: `${'b'.repeat(64)}/${name}`, sha256: sha(content) })),
      metamodels: [{ iri: base + 'metamodel#Operations', name: 'Operations', version: '1.0' }],
      publishedAt: '2026-12-11T09:00:00Z', ...over,
    });
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    let answer: { status: number; body: unknown } = { status: 201, body: kept() };
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.includes('/workspaces/')) return previous(url, request);
      requests.push({ path, request });
      if (request.method === 'POST') return Response.json(answer.body, { status: answer.status });
      return Response.json({ publish: true, namespace: workspace, bundles: [kept()] });
    });

    // The sets are offered where the platform names them for the account, and never under a host's access limit.
    const adapter = source();
    expect((await adapter.capabilities()).metamodelSets).toBeUndefined();
    Object.assign(access, { workspaceId: 'architecture', assetBundles: { publish: false } });
    expect((await adapter.capabilities()).metamodelSets).toEqual({ publish: false, adopt: false });
    expect((await source({ access: 'propose' }).capabilities()).metamodelSets).toBeUndefined();
    for (const invalid of [{ assetBundles: { publish: 'yes' } }, { assetBundles: null }, { assetBundles: {} },
      { assetBundles: { publish: true, adopt: 'yes' } }, { assetBundles: { publish: true, adopt: null } },
      { assetBundles: { publish: true }, workspaceId: undefined }]) {
      Object.assign(access, { workspaceId: 'architecture' }, invalid);
      await expect(adapter.capabilities(), JSON.stringify(invalid)).rejects.toThrow('invalid editing access');
    }

    const opened = await adapter.open(modelRef);
    try {
      const sets = opened.platform!.metamodelSets!;
      // Until the platform has named the workspace for this account, nothing is asked.
      Object.assign(access, { workspaceId: 'architecture', assetBundles: undefined });
      await adapter.capabilities();
      await expect(sets.list()).rejects.toThrow('lists no metamodel sets');
      await expect(sets.publish(documents)).rejects.toThrow('lists no metamodel sets');
      expect(requests).toEqual([]);

      Object.assign(access, { assetBundles: { publish: true } });
      expect((await adapter.capabilities()).metamodelSets).toEqual({ publish: true, adopt: false });
      const shown = await sets.list();
      expect(shown).toMatchObject({ publish: true, namespace: workspace });
      expect(shown.sets).toEqual([{ id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: base, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
        documents: documents.map(({ iri, content }) => ({ iri, sha256: sha(content) })),
        metamodels: [{ iri: base + 'metamodel#Operations', name: 'Operations', version: '1.0' }] }]);

      const published = await sets.publish(documents);
      expect(published).toMatchObject({ created: true, set: { id: 'b'.repeat(64), namespace: base, revision: 1 } });
      // Other documents at the address are its next revision, which the platform numbers (PD-16).
      answer = { status: 201, body: kept({ id: 'd'.repeat(64), revision: 2 }) };
      expect(await sets.publish(documents)).toMatchObject({ created: true, set: { id: 'd'.repeat(64), namespace: base, revision: 2 } });
      // The same set again is the stored one.
      answer = { status: 200, body: kept() };
      expect((await sets.publish(documents)).created).toBe(false);

      const [read, sent] = requests;
      expect(requests.filter(made => made.request.method === 'POST')).toHaveLength(3);
      expect([read, sent].map(made => [made!.request.method, made!.path])).toEqual([['GET', setsPath], ['POST', setsPath]]);
      expect(new Headers(read!.request.headers).has('X-Test-CSRF')).toBe(false);
      expect(new Headers(sent!.request.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      expect(sent!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      // The request says that the documents are read by anyone, as the member confirmed.
      expect(JSON.parse(String(sent!.request.body))).toEqual({
        public: true, documents: documents.map(({ iri, name, content }) => ({ iri, name, content })),
      });

      // What the platform stored has to be what was sent: the same documents, each with the bytes sent.
      const [onto, manifest] = kept().documents;
      for (const different of [
        kept({ documents: [onto] }), kept({ documents: [onto, { ...manifest, sha256: sha('# Ubersicht\n') }] }),
        kept({ documents: [onto, { ...manifest, iri: base + 'manifest#' }] }),
        kept({ documents: [onto, manifest, { iri: base + 'shapes#', path: 'shapes.ttl', sha256: sha('') }] }),
      ]) {
        answer = { status: 201, body: different };
        await expect(sets.publish(documents), JSON.stringify(different)).rejects.toThrow('different metamodel set');
      }
      for (const malformed of [{ ...kept(), id: 'none' }, kept({ revision: 0 }), kept({ revision: undefined })]) {
        answer = { status: 201, body: malformed };
        await expect(sets.publish(documents), JSON.stringify(malformed)).rejects.toThrow('invalid list of metamodel sets');
      }

      // The platform's refusal keeps its status, code and sentence, which say what the workspace tells the member.
      // An address takes later revisions: a platform's refusal of one as taken is no reason the workspace tells.
      for (const [status, code, outcome] of [[422, 'invalid_asset_bundle', 'refused'], [400, 'invalid_request', 'refused'],
        [409, 'asset_namespace_taken', undefined], [403, 'forbidden', 'forbidden'], [404, 'not_found', 'gone'],
        [503, 'unavailable', 'unavailable']] as const) {
        answer = { status, body: { code, message: 'The platform says why.' } };
        const failure = await sets.publish(documents).catch((error: unknown) => error);
        expect(failure).toMatchObject({ status, code, message: 'The platform says why.' });
        expect(setRefusal(failure)?.outcome).toBe(outcome);
      }
    } finally { await opened.close(); }

    // A host that limits the element's access and a bearer host get no sets, as they get no members.
    for (const settings of [{ access: 'propose' as const }, { authentication: 'bearer' as const }]) {
      const limited = await source(settings).open(modelRef);
      try { expect(limited.platform!.metamodelSets).toBeUndefined(); } finally { await limited.close(); }
    }
  });

  it('reads a set of the workspace back as the platform keeps it, to edit its next revision (Req 14.2)', async () => {
    const { source, fetcher, access } = prepare();
    Object.assign(access, { workspaceId: 'architecture', assetBundles: { publish: true } });
    const base = 'https://platform.example.test/meta/team/architecture/operations/1.0.0/';
    const id = 'b'.repeat(64);
    const stored = `${API}/tenants/team/workspaces/architecture/asset-bundles/${id}`;
    // The platform names each document of a set by the set and the file name it was sent with.
    const texts = [['onto#', 'operations-onto.ttl', '<urn:a> a <urn:b> .\n'], ['metamodel#', 'operations-metamodel.ttl', '# Übersicht\n']] as const;
    const entries = texts.map(([part, name, text]) => ({ iri: base + part, path: `${id}/${name}`, sha256: sha(text) }));
    const indexOf = (listed: readonly unknown[]) => JSON.stringify({ documents: listed }, null, 2) + '\n';
    const pinOf = (index: string, listed: readonly { iri: string; path: string; sha256: string }[]) => sha(['linked-archi.model-assets/v2', id,
      sha(index), listed.map(entry => `${entry.iri}\t${entry.path}\t${entry.sha256}\n`).sort().join('')].join('\n'));
    const kept = (over: Partial<PublishedSet> = {}): PublishedSet => ({
      id, sha256: pinOf(indexOf(entries), entries), namespace: base, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
      documents: entries.map(({ iri, sha256 }) => ({ iri, sha256 })),
      metamodels: [{ iri: base + 'metamodel#Operations', name: 'Operations', version: '1.0' }], ...over,
    });
    const state: { index: string; refusal?: { status: number; code: string } } = { index: indexOf(entries) };
    const requests: { path: string; request: RequestInit }[] = [];
    const previous = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.startsWith(stored)) return previous(url, request);
      requests.push({ path, request });
      if (state.refusal) return Response.json({ code: state.refusal.code, message: 'The platform says why.' }, { status: state.refusal.status });
      if (path === stored) return new Response(new TextEncoder().encode(state.index));
      const text = texts.find(([, , content]) => path === `${stored}/documents/${sha(content)}`)?.[2];
      return text === undefined ? Response.json({ code: 'not_found' }, { status: 404 }) : new Response(new TextEncoder().encode(text));
    });

    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      const sets = opened.platform!.metamodelSets!;
      // Each document under the file name it was published with, with its text: what a tool that edits it is given.
      expect(await sets.documents!(kept())).toEqual(texts.map(([part, name, content]) => ({ iri: base + part, name, content })));
      expect(requests.map(made => [made.request.method, made.path])).toEqual([
        ['GET', stored], ['GET', `${stored}/documents/${sha(texts[0][2])}`], ['GET', `${stored}/documents/${sha(texts[1][2])}`]]);
      // Reading changes nothing: no request carries the token a change needs.
      expect(requests.every(made => !new Headers(made.request.headers).has('X-Test-CSRF'))).toBe(true);
      expect(requests[0]!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });

      // What is not a set of the list is not asked for.
      requests.length = 0;
      for (const malformed of [kept({ id: 'la-gram-bundled' }), kept({ id: 'b'.repeat(63) }), kept({ sha256: 'none' })])
        await expect(sets.documents!(malformed), JSON.stringify(malformed)).rejects.toThrow('The metamodel set identifier is invalid.');
      expect(requests).toEqual([]);

      // The stored set has to be the listed one: its pin, its documents and their bytes, under names a set is sent with.
      await expect(sets.documents!(kept({ sha256: 'a'.repeat(64) }))).rejects.toThrow('does not match its pin');
      await expect(sets.documents!(kept({ documents: kept().documents.slice(0, 1) }))).rejects.toThrow('different metamodel set');
      await expect(sets.documents!(kept({ documents: [...kept().documents, { iri: base + 'shapes#', sha256: sha('') }] })))
        .rejects.toThrow('different metamodel set');
      await expect(sets.documents!(kept({ documents: [kept().documents[0]!, { iri: base + 'metamodel#', sha256: sha('# Ubersicht\n') }] })))
        .rejects.toThrow('different metamodel set');
      const renamed = [entries[0]!, { ...entries[1]!, path: `${id}/operations metamodel.ttl` }];
      state.index = indexOf(renamed);
      await expect(sets.documents!(kept({ sha256: pinOf(state.index, renamed) }))).rejects.toThrow('The index of the metamodel bundle');
      const foreign = [entries[0]!, { ...entries[1]!, path: `${id}/operations-metamodel.trig` }];
      state.index = indexOf(foreign);
      await expect(sets.documents!(kept({ sha256: pinOf(state.index, foreign) }))).rejects.toThrow('different metamodel set');
      state.index = indexOf(entries);

      // The platform's refusal keeps its status and code, which say what the workspace tells the member.
      for (const [status, code, outcome] of [[403, 'forbidden', 'forbidden'], [404, 'not_found', 'gone'], [503, 'unavailable', 'unavailable']] as const) {
        state.refusal = { status, code };
        const failure = await sets.documents!(kept()).catch((error: unknown) => error);
        expect(failure).toMatchObject({ status, code, message: 'The platform says why.' });
        expect(setRefusal(failure)?.outcome).toBe(outcome);
      }
      state.refusal = undefined;

      // Until the platform has named the workspace for this account, nothing is asked.
      requests.length = 0;
      Object.assign(access, { assetBundles: undefined });
      await adapter.capabilities();
      await expect(sets.documents!(kept())).rejects.toThrow('lists no metamodel sets');
      expect(requests).toEqual([]);
    } finally { await opened.close(); }
  });

  it('asks the platform to check a set of the workspace, with fresh CSRF and nothing else sent (Req 14.7)', async () => {
    const { source, fetcher, access } = prepare();
    const setsPath = API + '/tenants/team/workspaces/architecture/asset-bundles';
    const id = 'b'.repeat(64);
    const bundled = 'c'.repeat(64);
    const previous = fetcher.getMockImplementation()!;
    const requests: { path: string; request: RequestInit }[] = [];
    let answer: { status: number; body: unknown } = { status: 200, body: { id, loads: true, bundledAssetsSha256: bundled } };
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (!path.includes('/workspaces/')) return previous(url, request);
      requests.push({ path, request });
      return Response.json(answer.body, { status: answer.status });
    });
    Object.assign(access, { workspaceId: 'architecture', assetBundles: { publish: false } });
    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      const sets = opened.platform!.metamodelSets!;
      expect(await sets.check(id)).toEqual({ id, loads: true });
      const [made] = requests;
      expect([made!.request.method, made!.path]).toEqual(['POST', `${setsPath}/${id}/check`]);
      expect(made!.request.body).toBeUndefined();
      const headers = new Headers(made!.request.headers);
      expect([headers.get('X-Test-CSRF'), headers.has('Content-Type')]).toEqual([expect.stringMatching(/^token-/), false]);
      expect(made!.request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin' });
      answer = { status: 200, body: { id, loads: false, reason: 'The set could not load its metamodel X.', bundledAssetsSha256: bundled } };
      expect(await sets.check(id)).toEqual({ id, loads: false, reason: 'The set could not load its metamodel X.' });
      // An answer about another set is not taken for this one.
      answer = { status: 200, body: { id: 'd'.repeat(64), loads: true, bundledAssetsSha256: bundled } };
      await expect(sets.check(id)).rejects.toThrow('invalid check of a metamodel set');
      // Nothing but the identifier of a set goes into the address.
      await expect(sets.check('../members')).rejects.toThrow('identifier is invalid');
      expect(requests).toHaveLength(3);

      // The platform's refusal keeps its status, code and sentence, which say why the check stopped.
      for (const [status, code, outcome] of [[403, 'forbidden', 'forbidden'], [404, 'not_found', 'gone'],
        [503, 'unavailable', 'unavailable']] as const) {
        answer = { status, body: { code, message: 'The platform says why.' } };
        const failure = await sets.check(id).catch((error: unknown) => error);
        expect(failure).toMatchObject({ status, code, message: 'The platform says why.' });
        expect(setRefusal(failure)?.outcome).toBe(outcome);
      }
    } finally { await opened.close(); }
  });

  // A version on the assets every installation ships: the only kind that takes a set.
  const BUNDLED = { ...VERSION, sha256: sha(MODEL_QUAD), assetBundle: { id: 'la-gram-bundled', sha256: '1'.repeat(64) } };
  const SET_BASE = 'https://platform.example.test/meta/team/architecture/operations/1.0.0/';
  const SET: PublishedSet = {
    id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: SET_BASE, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
    documents: [{ iri: SET_BASE + 'metamodel#', sha256: 'd'.repeat(64) }],
    metamodels: [{ iri: SET_BASE + 'metamodel#Operations', name: 'Operations', version: '1.0' },
      { iri: SET_BASE + 'metamodel#Support', name: 'Support', version: '1.0' }],
  };
  const SET_PIN = { id: SET.id, sha256: SET.sha256 };
  const adopting = { workspaceId: 'architecture', assetBundles: { publish: false, adopt: true } };

  it('offers a first set to a complete model on the bundled assets, at the head of its branch (Req 14.6)', async () => {
    const { source, access, history } = prepare(BUNDLED, MODEL_QUAD);
    Object.assign(access, adopting);
    const adapter = source();
    expect((await adapter.capabilities()).metamodelSets).toEqual({ publish: false, adopt: true });
    const offered = async (from: PlatformModelSource, version?: { id: string }) => {
      const opened = await from.open(modelRef, version);
      try { return typeof opened.platform!.adoptMetamodelSet === 'function'; } finally { await opened.close(); }
    };
    expect(await offered(adapter)).toBe(true);
    // An earlier version is read, not changed.
    history.set('earlier', { manifest: { ...BUNDLED, id: 'earlier' }, rdf: MODEL_QUAD });
    expect(await offered(adapter, { id: 'earlier' })).toBe(false);
    // A host that limits the element's access and a bearer host have nothing of the workspace's sets.
    expect(await offered(source({ access: 'propose' }))).toBe(false);
    expect(await offered(source({ authentication: 'bearer' }))).toBe(false);
    // A model on a set takes no other.
    history.set(BUNDLED.id, { manifest: { ...BUNDLED, assetBundle: SET_PIN }, rdf: MODEL_QUAD });
    expect(await offered(adapter)).toBe(false);
    // A set is adopted on the whole model: an account that reads some of its graphs is offered none.
    history.set(BUNDLED.id, { manifest: { ...BUNDLED, complete: false, graphs: BUNDLED.graphs.slice(0, 1) }, rdf: MODEL_QUAD });
    expect(await offered(adapter)).toBe(false);
  });

  it('opens the head of a branch on a set of the workspace and names the set in the change it submits (Req 14.6)', async () => {
    const { source, access, fetcher, history, bearer } = prepare(BUNDLED, MODEL_QUAD);
    Object.assign(access, adopting);
    const stored = `${API}/tenants/team/workspaces/architecture/asset-bundles/${SET.id}`;
    const index = new TextEncoder().encode('{"documents": []}\n');
    const manifestText = '# The manifest of the set\n';
    const requests: { path: string; request: RequestInit }[] = [];
    const previous = fetcher.getMockImplementation()!;
    let head = BUNDLED.id;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (path === `${MODEL}/branches/${BRANCH.id}`) return Response.json({ ...BRANCH, headVersion: head });
      if (path === `${MODEL}/branches/${BRANCH.id}/change-sets`) {
        requests.push({ path, request });
        return Response.json({ id: 'adoption-review' }, { status: 201 });
      }
      if (!path.startsWith(stored)) return previous(url, request);
      requests.push({ path, request });
      if (path === stored) return new Response(index);
      if (path === `${stored}/documents/${sha(manifestText)}`) return new Response(new TextEncoder().encode(manifestText));
      return Response.json({ code: 'not_found' }, { status: 404 });
    });
    // An editor that keeps what the kernel keeps: the version's statements, and what a draft adds to them.
    const CONFORMS = 'https://meta.linked.archi/core#modelConformsToMetamodel';
    const statement = (object: string) => `<${GRAPH_MODEL}> { <${MODEL_IRI}> <${CONFORMS}> <${object}> . }`;
    const editors: { readonly added: string[]; readonly serialize: ReturnType<typeof vi.fn>; readonly dispose: ReturnType<typeof vi.fn>;
      readonly declareMetamodels: ReturnType<typeof vi.fn> }[] = [];
    let undeclarable: string | undefined;
    const plain = vi.mocked(EditableModel.open).getMockImplementation()!;
    vi.mocked(EditableModel.open).mockImplementation(async text => {
      const added: string[] = [];
      const editor = {
        iri: MODEL_IRI, writable: true, errors: [], label: 'Shop', dirty: false, added, dispose: vi.fn(),
        serialize: vi.fn(() => [text, ...added].join('\n')),
        declareMetamodels: vi.fn(async (iris: readonly string[]) => {
          if (undeclarable) throw new Error(undeclarable);
          added.push(...iris.map(statement));
        }),
        changeSet: vi.fn(() => 'draft'),
        io: { serializeQuads: (quads: readonly { object: { value: string } }[]) => quads.map(quad => quad.object.value).join('\n') },
      };
      editors.push(editor);
      return editor as never;
    });
    const change = { id: 'urn:change', model: modelRef, base: { id: BUNDLED.id }, origin: 'workspace' as const,
      intent: 'propose' as const, trig: 'draft', sha256: sha('draft') };
    const body = () => JSON.parse(String(requests.at(-1)!.request.body));

    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      // The version as it is published: on its own pin, and a change of it names no set.
      expect(vi.mocked(makePlatformAssetSource).mock.calls.at(-1)![0]).toEqual(BUNDLED.assetBundle);
      expect(opened.platform!.assetBundle).toEqual(BUNDLED.assetBundle);
      expect(opened.platform!.adoption).toBeUndefined();
      expect(editors[0]!.declareMetamodels).not.toHaveBeenCalled();
      editors[0]!.added.push(statement('urn:another-metamodel'));
      await expect(opened.submit(change)).resolves.toEqual({ status: 'proposed', reviewId: 'adoption-review' });
      expect(body()).toEqual({ baseVersion: BUNDLED.id, origin: 'workspace', removed: { trig: '', sha256: EMPTY_SHA },
        added: { trig: 'urn:another-metamodel', sha256: sha('urn:another-metamodel') } });
      requests.length = 0;

      const draft = await opened.platform!.adoptMetamodelSet!(SET);
      try {
        // The same version of the same branch, opened on the set in place of the version's pin.
        expect(draft.ref).toEqual(opened.ref);
        expect(draft.base).toEqual(opened.base);
        expect(draft.readOnly).toBe(false);
        expect(draft.platform!.assetBundle).toEqual(BUNDLED.assetBundle);
        expect(draft.platform!.adoption).toEqual(SET_PIN);
        // One set for a model: the draft that takes one is offered no other.
        expect(draft.platform!.adoptMetamodelSet).toBeUndefined();
        const [pin, assets] = vi.mocked(makePlatformAssetSource).mock.calls.at(-1)!;
        expect(pin).toEqual(SET_PIN);
        // The declaration follows the snapshot a submission is compared with: it is the draft's first change.
        const editor = editors[1]!;
        expect(editor.declareMetamodels.mock.calls).toEqual([[SET.metamodels.map(metamodel => metamodel.iri)]]);
        expect(editor.serialize).toHaveBeenCalledOnce();
        expect(editor.serialize.mock.invocationCallOrder[0]!).toBeLessThan(editor.declareMetamodels.mock.invocationCallOrder[0]!);

        // The set is read where its workspace keeps it, with the member's session. The asset source checks the bytes.
        const reader = assets.extension!;
        expect(requests).toEqual([]);
        expect([...new Uint8Array(await reader.index())]).toEqual([...index]);
        expect(new TextDecoder().decode(await reader.document(sha(manifestText)))).toBe(manifestText);
        const refusal = await reader.document('0'.repeat(64)).catch(failure => failure);
        expect(refusal).toMatchObject({ status: 404, code: 'not_found' });
        expect(setRefusal(refusal)?.outcome).toBe('gone');
        for (const digest of ['', '../rdf', SET.sha256.toUpperCase(), SET.sha256 + '/..'])
          await expect(reader.document(digest)).rejects.toThrow('Invalid metamodel document digest.');
        expect(requests.map(made => [made.request.method, made.path])).toEqual([
          ['GET', stored], ['GET', `${stored}/documents/${sha(manifestText)}`], ['GET', `${stored}/documents/${'0'.repeat(64)}`],
        ]);
        for (const { request } of requests) {
          expect(request).toMatchObject({ mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store' });
          expect(new Headers(request.headers).has('X-Test-CSRF')).toBe(false);
          expect(new Headers(request.headers).has('Authorization')).toBe(false);
        }
        requests.length = 0;

        // The change set carries the declarations and names the set: the platform checks the candidate against it.
        await expect(draft.submit(change)).resolves.toEqual({ status: 'proposed', reviewId: 'adoption-review' });
        const declared = SET.metamodels.map(metamodel => metamodel.iri).join('\n');
        expect(body()).toEqual({ baseVersion: BUNDLED.id, origin: 'workspace', removed: { trig: '', sha256: EMPTY_SHA },
          added: { trig: declared, sha256: sha(declared) }, assetBundle: SET_PIN });
        expect(new Headers(requests.at(-1)!.request.headers).get('X-Test-CSRF')).toMatch(/^token-/);
        requests.length = 0;

        // The workspace withdrawn from the account: nothing more of the set is asked for.
        Object.assign(access, { assetBundles: undefined });
        await adapter.capabilities();
        await expect(reader.index()).rejects.toThrow('lists no metamodel sets');
        await expect(reader.document(sha(manifestText))).rejects.toThrow('lists no metamodel sets');
        expect(requests).toEqual([]);
        Object.assign(access, adopting);
        await adapter.capabilities();
      } finally { await draft.close(); }

      // What the platform would refuse opens nothing and asks for nothing of the set: a set that is not one,
      // an account without the right, a branch that has moved to a version on a set.
      const adopt = opened.platform!.adoptMetamodelSet!;
      for (const malformed of [{ ...SET, id: 'la-gram-bundled' }, { ...SET, sha256: 'c'.repeat(63) }, { ...SET, metamodels: [] }])
        await expect(adopt(malformed), JSON.stringify(malformed)).rejects.toThrow('A metamodel set is adopted on the complete current version of a branch.');
      Object.assign(access, { assetBundles: { publish: true, adopt: false } });
      await adapter.capabilities();
      await expect(adopt(SET)).rejects.toThrow('This account cannot adopt a metamodel set for this model.');
      Object.assign(access, adopting);
      await adapter.capabilities();
      history.set('second', { manifest: { ...BUNDLED, id: 'second', assetBundle: SET_PIN }, rdf: MODEL_QUAD });
      head = 'second';
      await expect(adopt(SET)).rejects.toThrow('This model is on a metamodel set already.');
      head = BUNDLED.id;
      // The account has been limited to some of the model's graphs since: its scope is what changed.
      history.set(BUNDLED.id, { manifest: { ...BUNDLED, complete: false, graphs: BUNDLED.graphs.slice(0, 1) }, rdf: MODEL_QUAD });
      const narrowed = await adopt(SET).catch((failure: unknown) => failure);
      expect(narrowed).toBeInstanceOf(PlatformScopeError);
      expect(narrowed).toMatchObject({ message: 'A metamodel set is adopted on the complete current version of a branch.' });
      history.set(BUNDLED.id, { manifest: BUNDLED, rdf: MODEL_QUAD });
      expect(editors).toHaveLength(2);
      expect(requests).toEqual([]);

      // A set whose metamodels cannot be declared opens nothing: its editor is given up.
      undeclarable = 'The metamodel could not be loaded. Missing shapes.';
      await expect(adopt(SET)).rejects.toThrow('The metamodel could not be loaded. Missing shapes.');
      expect(editors).toHaveLength(3);
      expect(editors[2]!.dispose).toHaveBeenCalledOnce();
      expect(bearer).not.toHaveBeenCalled();
    } finally {
      await opened.close();
      vi.mocked(EditableModel.open).mockImplementation(plain);
    }
  });

  it('opens the head of a branch on another revision of its set, and names it in a change of the pin alone (Req 14.6, PD-16)', async () => {
    // A version on revision 1 of a set, and revision 2 at the same address.
    const ON_SET = { ...BUNDLED, assetBundle: SET_PIN };
    const LATER: PublishedSet = { ...SET, id: 'e'.repeat(64), sha256: 'f'.repeat(64), revision: 2, publishedAt: '2026-12-15T09:00:00Z' };
    const LATER_PIN = { id: LATER.id, sha256: LATER.sha256 };
    const { source, access, fetcher, history } = prepare(ON_SET, MODEL_QUAD);
    Object.assign(access, adopting);
    const stored = `${API}/tenants/team/workspaces/architecture/asset-bundles/${LATER.id}`;
    const requests: { path: string; request: RequestInit }[] = [];
    const previous = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (url, request) => {
      const path = new URL(url).pathname;
      if (path === `${MODEL}/branches/${BRANCH.id}/change-sets`) {
        requests.push({ path, request });
        return Response.json({ id: 'move-review' }, { status: 201 });
      }
      if (!path.startsWith(stored)) return previous(url, request);
      requests.push({ path, request });
      return new Response(new TextEncoder().encode('{"documents": []}\n'));
    });
    // An editor that keeps the version's statements: neither the version nor the draft of a move changes one.
    const editors: { readonly declareMetamodels: ReturnType<typeof vi.fn> }[] = [];
    const plain = vi.mocked(EditableModel.open).getMockImplementation()!;
    vi.mocked(EditableModel.open).mockImplementation(async text => {
      const editor = {
        iri: MODEL_IRI, writable: true, errors: [], label: 'Shop', dirty: false, dispose: vi.fn(), serialize: vi.fn(() => text),
        declareMetamodels: vi.fn(async () => undefined), changeSet: vi.fn(() => 'draft'), io: { serializeQuads: () => '' },
      };
      editors.push(editor);
      return editor as never;
    });
    const change = { id: 'urn:change', model: modelRef, base: { id: ON_SET.id }, origin: 'workspace' as const,
      intent: 'propose' as const, trig: 'draft', sha256: sha('draft') };

    const adapter = source();
    await adapter.capabilities();
    const opened = await adapter.open(modelRef);
    try {
      // A version on a set is offered the other revisions of that set, and no other set.
      expect(opened.platform!.adoptMetamodelSet).toBeUndefined();
      expect(typeof opened.platform!.moveToRevision).toBe('function');
      // A draft that changes nothing has nothing to submit: only a move changes the pin alone.
      await expect(opened.submit(change)).resolves.toEqual({ status: 'refused', reason: 'The draft has no RDF changes to submit.' });
      expect(requests).toEqual([]);

      const draft = await opened.platform!.moveToRevision!(LATER);
      try {
        // The same version of the same branch, read with the revision; the version keeps its pin until the move is published.
        expect(draft.ref).toEqual(opened.ref);
        expect(draft.base).toEqual(opened.base);
        expect(draft.readOnly).toBe(false);
        expect(draft.platform!.assetBundle).toEqual(SET_PIN);
        expect(draft.platform!.adoption).toEqual({ ...LATER_PIN, from: SET_PIN });
        expect(draft.platform!.moveToRevision).toBeUndefined();
        expect(draft.platform!.adoptMetamodelSet).toBeUndefined();
        const [pin, assets] = vi.mocked(makePlatformAssetSource).mock.calls.at(-1)!;
        expect(pin).toEqual(LATER_PIN);
        await assets.extension!.index();
        expect(requests.map(made => [made.request.method, made.path])).toEqual([['GET', stored]]);
        requests.length = 0;
        // A revision has the metamodels of the set the version declares: the draft declares nothing.
        expect(editors[1]!.declareMetamodels).not.toHaveBeenCalled();

        // The change set changes no statement and names the revision as the platform lists it: its identifier and pin.
        await expect(draft.submit(change)).resolves.toEqual({ status: 'proposed', reviewId: 'move-review' });
        expect(JSON.parse(String(requests.at(-1)!.request.body))).toEqual({ baseVersion: ON_SET.id, origin: 'workspace',
          removed: { trig: '', sha256: EMPTY_SHA }, added: { trig: '', sha256: EMPTY_SHA }, assetBundle: LATER_PIN });
        expect(new Headers(requests.at(-1)!.request.headers).get('X-Test-CSRF')).toMatch(/^token-/);
      } finally { await draft.close(); }

      // The revision the version is on, what is not a set, or an account without the right opens nothing.
      const move = opened.platform!.moveToRevision!;
      await expect(move(SET)).rejects.toThrow('This model is on a metamodel set already.');
      for (const malformed of [{ ...LATER, id: 'la-gram-bundled' }, { ...LATER, sha256: 'f'.repeat(63) }, { ...LATER, metamodels: [] }])
        await expect(move(malformed), JSON.stringify(malformed)).rejects.toThrow('A metamodel set is adopted on the complete current version of a branch.');
      Object.assign(access, { assetBundles: { publish: true, adopt: false } });
      await adapter.capabilities();
      await expect(move(LATER)).rejects.toThrow('This account cannot adopt a metamodel set for this model.');
      Object.assign(access, adopting);
      await adapter.capabilities();
      expect(editors).toHaveLength(2);
    } finally {
      await opened.close();
      vi.mocked(EditableModel.open).mockImplementation(plain);
    }

    // A move starts at the head of a branch, in a session of the member's own, from the whole model.
    const offered = async (from: PlatformModelSource, version?: { id: string }) => {
      const opened = await from.open(modelRef, version);
      try { return typeof opened.platform!.moveToRevision === 'function'; } finally { await opened.close(); }
    };
    expect(await offered(adapter)).toBe(true);
    history.set('earlier', { manifest: { ...ON_SET, id: 'earlier' }, rdf: MODEL_QUAD });
    expect(await offered(adapter, { id: 'earlier' })).toBe(false);
    expect(await offered(source({ access: 'propose' }))).toBe(false);
    expect(await offered(source({ authentication: 'bearer' }))).toBe(false);
    history.set(ON_SET.id, { manifest: { ...ON_SET, complete: false, graphs: ON_SET.graphs.slice(0, 1) }, rdf: MODEL_QUAD });
    expect(await offered(adapter)).toBe(false);
  });

  it('reads the set a review names, and refuses one that is not a set (Req 14.6)', async () => {
    const { source, review } = prepare();
    const opened = await source().open(modelRef);
    try {
      expect((await opened.platform!.review(RESOLUTION.id)).review.assetBundle).toBeUndefined();
      review.resolved = { ...RESOLUTION, assetBundle: SET_PIN };
      expect((await opened.platform!.review(RESOLUTION.id)).review.assetBundle).toEqual(SET_PIN);
      for (const malformed of [null, {}, { id: 'la-gram-bundled', sha256: SET.sha256 }, { id: SET.id, sha256: 'c'.repeat(63) }, { id: SET.id }]) {
        review.resolved = { ...RESOLUTION, assetBundle: malformed as never };
        await expect(opened.platform!.review(RESOLUTION.id), JSON.stringify(malformed)).rejects.toThrow('invalid metamodel set for this review');
      }
    } finally { await opened.close(); }
  });
});
