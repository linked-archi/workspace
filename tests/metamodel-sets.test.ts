import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { chosenSetFiles, readSetFiles, type SetFile } from '../src/model/metamodel-set-files';
import {
  latestRevision, readPublishedSet, readPublishedSetList, readSetCheck, setRefusal, SET_BYTES, SET_DOCUMENT_BYTES, SET_DOCUMENT_LIMIT,
} from '../src/sources/metamodel-sets';

// The documents an authoring tool generated for one extension, under a workspace's address on a platform.
const WORKSPACE = 'https://platform.qualification.example.org/meta/acme/architecture/';
const BASE = `${WORKSPACE}operations/1.0.0/`;
const folder = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/metamodel-set');
const bytes = (text: string) => new TextEncoder().encode(text);
const file = (name: string, content: Uint8Array | string): SetFile => {
  const held = typeof content === 'string' ? bytes(content) : content;
  return { name, size: held.length, bytes: held };
};
const generated = readdirSync(folder).sort().map(name => file(name, new Uint8Array(readFileSync(join(folder, name)))));
const named = (name: string) => generated.find(item => item.name === `service-operations-${name}.ttl`)!;
const text = (item: SetFile) => new TextDecoder().decode(item.bytes);
const kinds = (files: readonly SetFile[], namespace?: string) => readSetFiles(files, namespace).problems;
// jsdom's typed arrays and Node's are of different realms: compare what they hold.
const held = (content: string | Uint8Array) => [...(typeof content === 'string' ? bytes(content) : content)];

const SHA = 'a'.repeat(64);
const stored = (over: Record<string, unknown> = {}) => ({
  id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: BASE, revision: 1,
  documents: [{ iri: `${BASE}onto#`, path: `${'b'.repeat(64)}/onto.ttl`, sha256: SHA }, { iri: `${BASE}metamodel#`, path: 'm.ttl', sha256: SHA }],
  metamodels: [{ iri: `${BASE}metamodel#ServiceOperations`, name: 'Service operations Metamodel', version: '1.0' }],
  publishedAt: '2026-12-11T09:00:00Z', ...over,
});

it('reads generated files as the set a model would load, without changing them (Req 14.5)', () => {
  const draft = readSetFiles(generated, WORKSPACE);
  expect(draft.problems).toEqual([]);
  expect(draft.namespace).toBe(BASE);
  expect(draft.metamodels).toEqual([{ iri: `${BASE}metamodel#ServiceOperations`, label: 'Service operations Metamodel' }]);
  // Each file under the IRI the kernel names its document by, answered at that IRI without its fragment.
  expect(draft.documents.map(({ name, iri, address }) => ({ name, iri, address }))).toEqual(
    ['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(part => ({
      name: `service-operations-${part}.ttl`, iri: `${BASE}${part}#`, address: `${BASE}${part}`,
    })));
  for (const document of draft.documents)
    expect(held(document.content)).toEqual(held(generated.find(item => item.name === document.name)!.bytes!));
  // Where the platform gave no address, nothing is said to be outside it.
  expect(readSetFiles(generated).problems).toEqual([]);
});

it('says what stands in the way before anything is sent (Req 14.5)', () => {
  expect(kinds([])).toEqual([{ kind: 'none' }]);
  // Over the count nothing else is looked at.
  const many = Array.from({ length: SET_DOCUMENT_LIMIT + 1 }, (_, index) => file(`f${index}.ttl`, 'not turtle'));
  expect(kinds(many)).toEqual([{ kind: 'many' }]);
  expect(readSetFiles(many).documents).toEqual([]);

  const other = `${WORKSPACE}other/1.0.0/`;
  expect(kinds(generated, other).map(problem => problem.kind)).toEqual(Array(5).fill('outside'));
  expect(kinds(generated, other)[0]).toEqual({ kind: 'outside', file: 'service-operations-metamodel.ttl', iri: `${BASE}metamodel#` });

  // A set without its manifest declares nothing a model could conform to.
  expect(kinds([named('onto'), named('shapes')])).toEqual([{ kind: 'no-metamodel' }]);

  const moved = file('moved-onto.ttl', text(named('onto')).replaceAll(`${BASE}onto`, `${WORKSPACE}operations/2.0.0/onto`));
  expect(kinds([...generated.filter(item => item !== named('onto')), moved], WORKSPACE)).toEqual([{ kind: 'apart' }]);
  expect(readSetFiles([named('metamodel'), moved]).namespace).toBeUndefined();

  expect(kinds([...generated, file('copy-of-onto.ttl', text(named('onto')))])).toEqual(
    [{ kind: 'same-address', file: 'service-operations-onto.ttl', other: 'copy-of-onto.ttl' }]);
  expect(kinds([...generated, file('SERVICE-operations-onto.ttl', text(named('onto')))])).toEqual(
    [{ kind: 'same-name', file: 'service-operations-onto.ttl', other: 'SERVICE-operations-onto.ttl' }]);

  expect(kinds([...generated,
    file('notes.txt', 'text'), file('.hidden.ttl', 'text'), file('a b.ttl', 'text'), file('nested/onto.ttl', 'text'),
    file('empty.ttl', ''), file('comment.ttl', '# nothing\n'),
    { name: 'large.ttl', size: SET_DOCUMENT_BYTES + 1 },
    file('latin1.ttl', new Uint8Array([0x3c, 0xe9, 0x3e])),
    file('broken.ttl', '<https://example.org/a> <https://example.org/b> .'),
    file('model.ttl', '<https://example.org/model> a <https://meta.linked.archi/core#Model> .'),
    file('blank.ttl', '[] <https://example.org/b> "c" .'),
  ])).toEqual([
    { kind: 'name', file: '.hidden.ttl' }, { kind: 'name', file: 'a b.ttl' },
    { kind: 'empty', file: 'empty.ttl' }, { kind: 'large', file: 'large.ttl' }, { kind: 'encoding', file: 'latin1.ttl' },
    { kind: 'name', file: 'nested/onto.ttl' }, { kind: 'name', file: 'notes.txt' },
    { kind: 'unreadable', file: 'broken.ttl', detail: expect.stringMatching(/line 1/) },
    { kind: 'empty', file: 'comment.ttl' }, { kind: 'model', file: 'model.ttl' }, { kind: 'unnamed', file: 'blank.ttl' },
  ]);
});

it('keeps a byte order mark, so that the file is sent as it is (Req 14.5)', () => {
  const marked = new Uint8Array([0xef, 0xbb, 0xbf, ...named('onto').bytes!]);
  const draft = readSetFiles([...generated.filter(item => item !== named('onto')), file('service-operations-onto.ttl', marked)]);
  // The kernel reads the marked text, and the mark is sent with it: what the platform stores is the file.
  expect(draft.problems).toEqual([]);
  expect(held(draft.documents.find(document => document.name === 'service-operations-onto.ttl')!.content)).toEqual(held(marked));
});

it('does not load a choice that is over the limits (Req 14.5)', async () => {
  const picked = (name: string, size: number) => ({ name, size, arrayBuffer: vi.fn(async () => new ArrayBuffer(size)) });
  const small = [picked('a.ttl', 3), picked('empty.ttl', 0), picked('large.ttl', SET_DOCUMENT_BYTES + 1)];
  expect((await chosenSetFiles(small)).map(item => item.bytes?.length)).toEqual([3, undefined, undefined]);
  expect(small.map(item => item.arrayBuffer.mock.calls.length)).toEqual([1, 0, 0]);

  const heavy = [picked('a.ttl', SET_DOCUMENT_BYTES), picked('b.ttl', SET_DOCUMENT_BYTES), picked('c.ttl', 1)];
  const chosen = await chosenSetFiles(heavy);
  expect(heavy.reduce((total, item) => total + item.size, 0)).toBe(SET_BYTES + 1);
  expect(heavy.every(item => item.arrayBuffer.mock.calls.length === 0)).toBe(true);
  expect(readSetFiles(chosen).problems).toEqual([{ kind: 'total' }]);

  const folderful = Array.from({ length: SET_DOCUMENT_LIMIT + 1 }, (_, index) => picked(`f${index}.ttl`, 1));
  expect(readSetFiles(await chosenSetFiles(folderful)).problems).toEqual([{ kind: 'many' }]);
  expect(folderful.every(item => item.arrayBuffer.mock.calls.length === 0)).toBe(true);
});

it('checks the platform\'s list of sets before it is shown (Req 14.5)', () => {
  const list = readPublishedSetList({ publish: true, namespace: WORKSPACE, bundles: [stored()] });
  expect(list).toEqual({ publish: true, check: false, namespace: WORKSPACE, sets: [{
    id: 'b'.repeat(64), sha256: 'c'.repeat(64), namespace: BASE, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
    documents: [{ iri: `${BASE}onto#`, sha256: SHA }, { iri: `${BASE}metamodel#`, sha256: SHA }],
    metamodels: [{ iri: `${BASE}metamodel#ServiceOperations`, name: 'Service operations Metamodel', version: '1.0' }],
  }] });
  // An installation that answers no address lists nothing and offers nothing.
  expect(readPublishedSetList({ publish: false, bundles: [] })).toEqual({ publish: false, check: false, sets: [] });
  // Checking the sets is offered where the platform says so (Req 14.7); one that says nothing of it offers none.
  expect(readPublishedSetList({ publish: false, check: true, bundles: [] })).toEqual({ publish: false, check: true, sets: [] });
  expect(readPublishedSetList({ publish: false, check: false, bundles: [] }).check).toBe(false);

  for (const answer of [
    undefined, null, [], { bundles: [] }, { publish: 'yes', bundles: [] }, { publish: true }, { publish: true, bundles: {} },
    { publish: true, namespace: 'meta/acme/', bundles: [] }, { publish: true, namespace: `${WORKSPACE}x`, bundles: [] },
    { publish: true, check: 'yes', bundles: [] }, { publish: true, check: null, bundles: [] },
    { publish: true, bundles: [stored(), stored()] },
    // An address numbers its revisions once each.
    { publish: true, bundles: [stored(), stored({ id: 'd'.repeat(64) })] },
    { publish: true, namespace: `${WORKSPACE}other/`, bundles: [stored()] },
  ]) expect(() => readPublishedSetList(answer), JSON.stringify(answer)).toThrow('invalid list of metamodel sets');

  const [document] = stored().documents;
  const [metamodel] = stored().metamodels;
  for (const over of [
    { id: 'B'.repeat(64) }, { id: 'short' }, { sha256: 7 }, { namespace: `${BASE}onto` }, { namespace: 'urn:set/' },
    { documents: [] }, { documents: 'none' }, { documents: [document, document] },
    { documents: Array.from({ length: SET_DOCUMENT_LIMIT + 1 }, (_, index) => ({ ...document, iri: `${BASE}d${index}` })) },
    { documents: [{ ...document, iri: 'https://elsewhere.example/onto#' }] }, { documents: [{ ...document, iri: `${BASE}on to` }] },
    { documents: [{ ...document, sha256: 'none' }] }, { documents: [null] },
    { metamodels: [] }, { metamodels: [{ ...metamodel, iri: 'https://elsewhere.example/metamodel#M' }] },
    { metamodels: [{ ...metamodel, name: ' ' }] }, { metamodels: [{ ...metamodel, version: 1 }] },
    { publishedAt: 'yesterday' }, { publishedAt: undefined },
    { revision: undefined }, { revision: 0 }, { revision: 1.5 }, { revision: '2' }, { revision: Number.MAX_SAFE_INTEGER + 1 },
  ]) expect(() => readPublishedSet(stored(over)), JSON.stringify(over)).toThrow('invalid list of metamodel sets');
});

it('lists the revisions of an address, and finds the latest one the next set follows (PD-16)', () => {
  const later = stored({ id: 'd'.repeat(64), revision: 2, publishedAt: '2026-12-15T09:00:00Z' });
  const other = stored({ id: 'e'.repeat(64), namespace: `${WORKSPACE}operations/2.0.0/`,
    documents: [{ iri: `${WORKSPACE}operations/2.0.0/onto#`, sha256: SHA }],
    metamodels: [{ iri: `${WORKSPACE}operations/2.0.0/metamodel#ServiceOperations`, name: 'Service operations Metamodel', version: '2.0' }] });
  const list = readPublishedSetList({ publish: true, namespace: WORKSPACE, bundles: [stored(), later, other] });
  expect(list.sets.map(set => [set.namespace, set.revision])).toEqual([[BASE, 1], [BASE, 2], [`${WORKSPACE}operations/2.0.0/`, 1]]);
  expect(latestRevision(list, BASE)?.id).toBe('d'.repeat(64));
  expect(latestRevision(list, `${WORKSPACE}operations/2.0.0/`)?.revision).toBe(1);
  // The order of the list does not decide which revision is the latest.
  expect(latestRevision(readPublishedSetList({ publish: true, bundles: [later, stored()] }), BASE)?.revision).toBe(2);
  expect(latestRevision(list, `${WORKSPACE}operations/3.0.0/`)).toBeUndefined();
  expect(latestRevision(undefined, BASE)).toBeUndefined();
});

it('tells the platform\'s refusals of a set apart (Req 14.5)', () => {
  const refused = (status: number, code = '', message?: string) => Object.assign(new Error(message), { status, code });
  expect(setRefusal(refused(422, 'invalid_asset_bundle', 'The set does not load: missing shapes.')))
    .toEqual({ outcome: 'refused', reason: 'The set does not load: missing shapes.' });
  expect(setRefusal(refused(400, 'invalid_request', 'A set names its documents.')))
    .toEqual({ outcome: 'refused', reason: 'A set names its documents.' });
  expect(setRefusal(refused(422))).toEqual({ outcome: 'refused' });
  // What a later set at the address must keep is the platform's reason, as any refusal of the documents.
  expect(setRefusal(refused(422, 'invalid_asset_bundle', 'This set would be revision 2 of the address.')))
    .toEqual({ outcome: 'refused', reason: 'This set would be revision 2 of the address.' });
  expect(setRefusal(refused(403, 'forbidden'))).toEqual({ outcome: 'forbidden' });
  expect(setRefusal(refused(404, 'not_found'))).toEqual({ outcome: 'gone' });
  expect(setRefusal(refused(503, 'unavailable'))).toEqual({ outcome: 'unavailable' });
  // Anything else says nothing of the set.
  // An address takes later revisions: a platform that refused one as taken says nothing this workspace tells apart.
  for (const error of [refused(409, 'asset_namespace_taken'), refused(409, 'conflict'), refused(500), refused(401),
    new Error('offline'), undefined, null, 'text'])
    expect(setRefusal(error)).toBeUndefined();
});

it('checks the platform\'s answer about a set before it is shown (Req 14.7)', () => {
  const id = 'b'.repeat(64);
  const bundled = 'c'.repeat(64);
  expect(readSetCheck({ id, loads: true, bundledAssetsSha256: bundled }, id)).toEqual({ id, loads: true });
  expect(readSetCheck({ id, loads: false, reason: 'The set could not load its metamodel <b>A</b>.', bundledAssetsSha256: bundled }, id))
    .toEqual({ id, loads: false, reason: 'The set could not load its metamodel <b>A</b>.' });
  // A set that loads has nothing more to say.
  expect(readSetCheck({ id, loads: true, reason: 'Loaded.', bundledAssetsSha256: bundled }, id)).toEqual({ id, loads: true });
  for (const answer of [
    undefined, null, {}, { id: 'd'.repeat(64), loads: true, bundledAssetsSha256: bundled }, { loads: true, bundledAssetsSha256: bundled },
    { id, loads: 'yes', bundledAssetsSha256: bundled }, { id, loads: true }, { id, loads: true, bundledAssetsSha256: 'none' },
    // A set that does not load comes with the reason.
    { id, loads: false, bundledAssetsSha256: bundled }, { id, loads: false, reason: '', bundledAssetsSha256: bundled },
    { id, loads: false, reason: 7, bundledAssetsSha256: bundled },
  ]) expect(() => readSetCheck(answer, id), JSON.stringify(answer)).toThrow('invalid check of a metamodel set');
});
