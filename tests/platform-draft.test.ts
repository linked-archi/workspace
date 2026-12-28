import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { BundledAssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { IRI, nn, triple } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { snapshotOf } from '@linked.archi/kernel/model-manager/version-history.js';
import { quadKey } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { EditableModel } from '../src/model/editor-session';
import { PlatformModelSource } from '../src/sources/platform-source';

// What a draft sends to the platform, with the real editor. A stored version can lack statements that the kernel adds
// when the model opens. The platform refuses a change set that removes a statement its version does not have.

const API = '/platform/api/v1';
const MODEL = API + '/tenants/team/models/shop';
const ROOT = 'https://example.org/acme/shop/';
const AM = 'https://meta.linked.archi/archimate4/onto#';
const TRIG = 'application/trig';
const BRANCH = { id: 'main', modelId: 'shop', headVersion: 'first', name: 'main' };
const fixtures = join(dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json')), 'fixtures/interoperability');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

vi.mock('../src/sources/platform-assets', async original => ({
  ...await original<typeof import('../src/sources/platform-assets')>(),
  makePlatformAssetSource: vi.fn(async () => new BundledAssetSource()),
}));

/**
 * The shop, in which Billing writes Customers, as the platform stores it. In `lacking` the relationship is there and
 * the direct statement that it stands for is not, as a deletion or a merge with an earlier kernel could leave them.
 * In `retired` the relationship names its ends with the terms that `arch:source` and `arch:target` replaced.
 */
let shop: { complete: string; lacking: string; retired: string; billing: string; customers: string; writes: string; direct: string };

beforeAll(async () => {
  const model = await EditableModel.open(readFileSync(join(fixtures, 'archimate4-demo.trig'), 'utf8'), 'shop.trig');
  try {
    const billing = model.create(AM + 'ApplicationComponent', 'Billing');
    const customers = model.create(AM + 'DataObject', 'Customers');
    const writes = model.relate(billing, customers, AM + 'WriteAccess');
    const complete = model.serialize('trig');
    const statement = model.store.getQuads(nn(billing), nn(AM + 'accesses'), nn(customers));
    model.store.removeQuads(statement);
    const lacking = model.serialize('trig');
    model.store.addQuads(statement);
    model.store.removeQuads([IRI.source, IRI.target].flatMap(end => model.store.getQuads(nn(writes), nn(end), null)));
    model.store.addQuads([triple(nn(writes), nn(IRI.legacyRelSource), nn(billing)), triple(nn(writes), nn(IRI.legacyRelTarget), nn(customers))]);
    shop = { complete, lacking, retired: model.serialize('trig'), billing, customers, writes,
      direct: `<${billing}> <${AM}accesses> <${customers}> .` };
  } finally {
    model.dispose();
  }
}, 30_000);

afterEach(() => { vi.unstubAllGlobals(); });

/** Opens a stored version through the platform's source, and keeps the change sets that are sent. */
async function openStored(trig: string) {
  const quads = parseModelText(trig, TRIG);
  const graphs = [...new Set(quads.map(quad => quad.graph.value))].map(iri => ({ iri, role: iri.slice(iri.lastIndexOf('/') + 1) }));
  const manifest = {
    id: BRANCH.headVersion, modelId: 'shop', modelIri: ROOT + 'model', sha256: sha(trig), complete: true, graphs,
    assetBundle: { id: 'la-gram-bundled', sha256: '1'.repeat(64) },
  };
  const sent: { removed: { trig: string }; added: { trig: string } }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, request: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === API + '/session')
      return Response.json({ issuer: 'https://identity.example.test', subject: 'editor', csrfHeader: 'X-Test-CSRF', csrfToken: 'token' });
    if (path === MODEL + '/branches/main') return Response.json(BRANCH);
    if (path === MODEL + '/versions/first') return Response.json(manifest);
    if (path === MODEL + '/versions/first/rdf') return new Response(trig, { headers: { 'Content-Type': TRIG } });
    if (path === MODEL + '/branches/main/change-sets') {
      sent.push(JSON.parse(String(request.body)));
      return Response.json({ id: 'review' }, { status: 201 });
    }
    throw new Error('Unexpected request ' + path);
  }));
  const source = new PlatformModelSource({
    kind: 'platform', url: API, tenantId: 'team', modelId: 'shop', assetBase: '/assets/',
    assetManifestUrl: '/assets/manifest.json', authentication: 'session',
  }, async () => null);
  const opened = await source.open({ iri: manifest.modelIri, branchId: BRANCH.id });
  const editor = opened.editor!;
  const submit = async () => {
    const draft = editor.changeSet('urn:change');
    return opened.submit({ id: 'urn:change', model: opened.ref, base: opened.base, origin: 'workspace', intent: 'propose', trig: draft, sha256: sha(draft) });
  };
  /** The version that the platform makes of the last change set, as the platform makes it. */
  const candidate = () => {
    const held = new Map(quads.map(quad => [quadKey(quad), quad]));
    const { removed, added } = sent.at(-1)!;
    for (const quad of parseModelText(removed.trig, TRIG)) {
      if (!held.delete(quadKey(quad))) throw new Error('A removed RDF quad is missing from the base version.');
    }
    for (const quad of parseModelText(added.trig, TRIG)) held.set(quadKey(quad), quad);
    return snapshotOf([...held.values()]);
  };
  return { opened, editor, submit, sent, candidate };
}

describe('a draft of a stored version that lacks the direct statement of a relationship', { timeout: 30_000 }, () => {
  it('shows the statement and leaves it out of an edit that has nothing to do with it', async () => {
    const { opened, editor, submit, sent, candidate } = await openStored(shop.lacking);
    try {
      expect(snapshotOf(parseModelText(shop.lacking, TRIG))).not.toContain(shop.direct);
      expect(editor.snapshot()).toContain(shop.direct);
      expect(editor.normalization).toEqual({ added: [shop.direct], removed: [] });
      editor.rename(shop.customers, 'Customer records');
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      expect(snapshotOf(parseModelText(sent[0]!.added.trig, TRIG))).not.toContain(shop.direct);
      expect(candidate()).not.toContain(shop.direct);
    } finally { await opened.close(); }
  });

  it('deletes the relationship', async () => {
    const { opened, editor, submit, candidate } = await openStored(shop.lacking);
    try {
      editor.unrelate(shop.writes);
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      // The platform's version is the draft: nothing of the relationship is left in it.
      expect(candidate()).toEqual(editor.snapshot());
      expect(candidate().some(line => line.includes(shop.writes))).toBe(false);
    } finally { await opened.close(); }
  });

  it('reconnects the relationship', async () => {
    const { opened, editor, submit, candidate } = await openStored(shop.lacking);
    try {
      const orders = editor.create(AM + 'DataObject', 'Orders');
      editor.reconnectRelationship(shop.writes, shop.billing, orders);
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      expect(candidate()).toEqual(editor.snapshot());
      expect(candidate()).toContain(`<${shop.billing}> <${AM}accesses> <${orders}> .`);
    } finally { await opened.close(); }
  });

  it('stores the statement again when the relationship is deleted and drawn again', async () => {
    const { opened, editor, submit, candidate } = await openStored(shop.lacking);
    try {
      editor.unrelate(shop.writes);
      editor.relate(shop.billing, shop.customers, AM + 'WriteAccess');
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      expect(candidate()).toContain(shop.direct);
      expect(candidate()).toEqual(editor.snapshot());
    } finally { await opened.close(); }
  });

  it('stores the statement when another relationship that stands for it is drawn', async () => {
    const { opened, editor, submit, candidate } = await openStored(shop.lacking);
    try {
      editor.relate(shop.billing, shop.customers, AM + 'ReadAccess');
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      expect(candidate()).toContain(shop.direct);
      expect(candidate()).toEqual(editor.snapshot());
    } finally { await opened.close(); }
  });
});

describe('a draft of a stored version that uses retired terms', { timeout: 30_000 }, () => {
  it('is refused if it removes what opening wrote in place of them, and is sent otherwise', async () => {
    const { opened, editor, submit, sent, candidate } = await openStored(shop.retired);
    try {
      expect(editor.normalization.removed).toEqual([
        `<${shop.writes}> <${IRI.legacyRelSource}> <${shop.billing}> .`,
        `<${shop.writes}> <${IRI.legacyRelTarget}> <${shop.customers}> .`,
      ]);
      editor.unrelate(shop.writes);
      await expect(submit()).resolves.toMatchObject({ status: 'refused' });
      expect(sent).toEqual([]);
      editor.undo();
      editor.rename(shop.customers, 'Customer records');
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      expect(candidate()).toEqual(expect.arrayContaining(editor.normalization.removed));
    } finally { await opened.close(); }
  });
});

describe('a draft of a complete stored version', { timeout: 30_000 }, () => {
  it('sends what the draft changes and nothing else', async () => {
    const { opened, editor, submit, candidate } = await openStored(shop.complete);
    try {
      expect(editor.normalization).toEqual({ added: [], removed: [] });
      editor.relate(shop.billing, shop.customers, AM + 'ReadAccess');
      editor.unrelate(shop.writes);
      await expect(submit()).resolves.toEqual({ status: 'proposed', reviewId: 'review' });
      expect(candidate()).toEqual(editor.snapshot());
      expect(candidate()).toContain(shop.direct);
    } finally { await opened.close(); }
  });
});
