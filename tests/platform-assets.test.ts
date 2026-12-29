// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUNDLED_ASSETS, BUNDLED_CATALOGUE_PATH, CATALOGUE_IRI,
} from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';
import { makePlatformAssetSource, readPinnedDocuments, type PinnedBundleReader } from '../src/sources/platform-assets';

const ORIGIN = 'https://workspace.example.test';
const MANIFEST = ORIGIN + '/workspace/assets/files.json';
const BASE = ORIGIN + '/workspace/';
const CORE = BUNDLED_ASSETS[0];
const VERSIONED = BUNDLED_ASSETS.find(asset => asset.versionIri)!;
const EXTENSION = 'https://example.test/extension/1.0/';
const BUNDLE = 'extension-1';
const encode = (text: string) => new TextEncoder().encode(text);
const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

interface Entry { iri: string; path: string; sha256: string }

/** The files of the page's bundled set, and the documents of one bundle. */
const bundledFiles = new Map<string, Uint8Array>([
  [CORE.path, encode('# The core ontology\n')],
  [VERSIONED.path, encode('# A metamodel ontology\n')],
  [BUNDLED_CATALOGUE_PATH, encode('# The catalogue\n')],
]);
const ONTO = encode('@prefix ext: <https://example.test/extension/1.0/onto#> .\next:Service a ext:Type .\n');
const SHAPES = encode('# Shapes of the extension\n');
const entries: readonly Entry[] = [
  { iri: EXTENSION + 'onto#', path: 'extension-onto.ttl', sha256: sha(ONTO) },
  { iri: EXTENSION + 'shapes#', path: 'shapes/extension-shapes.TRIG', sha256: sha(SHAPES) },
];
const documents = new Map([[sha(ONTO), ONTO], [sha(SHAPES), SHAPES]]);

function bundledDigest(files: ReadonlyMap<string, Uint8Array> = bundledFiles): string {
  return sha([...files.keys()].sort().map(path => `${path}\t${sha(files.get(path)!)}\n`).join(''));
}

/** The pin as the platform's model codec computes it for a sealed bundle: over the bundle, not the bundled set beside it. */
function bundlePin(index: Uint8Array, listed: readonly Entry[] = entries, id = BUNDLE): string {
  const lines = listed.map(entry => `${entry.iri}\t${entry.path}\t${entry.sha256}\n`).sort().join('');
  return sha(['linked-archi.model-assets/v2', id, sha(index), lines].join('\n'));
}

function indexOf(listed: readonly unknown[]): Uint8Array {
  return encode(JSON.stringify({ documents: listed }, null, 2) + '\n');
}

function reader(index: Uint8Array, stored: ReadonlyMap<string, Uint8Array> = documents) {
  return {
    index: vi.fn(async () => buffer(index)),
    document: vi.fn(async (digest: string) => {
      const bytes = stored.get(digest);
      if (!bytes) throw new Error('not listed');
      return buffer(bytes);
    }),
  } satisfies PinnedBundleReader;
}

function serve(files: ReadonlyMap<string, Uint8Array> = bundledFiles) {
  const fetcher = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url === MANIFEST)
      return Response.json({ files: Object.fromEntries([...files].map(([path, bytes]) => [path, sha(bytes)])) });
    const path = url.startsWith(BASE + 'assets/') ? url.slice((BASE + 'assets/').length) : '';
    const bytes = files.get(path);
    return bytes ? new Response(buffer(bytes)) : new Response('', { status: 404 });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

const open = (pin: { id: string; sha256: string } | undefined, extension?: PinnedBundleReader, earlier?: readonly string[]) =>
  makePlatformAssetSource(pin, {
    assetManifestUrl: MANIFEST, assetBase: BASE, ...(extension ? { extension } : {}), ...(earlier ? { earlier } : {}),
  });

beforeEach(() => { vi.stubGlobal('location', new URL(BASE)); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('the pinned assets of a platform version (Req 2.3)', () => {
  it('answers the bundled set for its own pin and asks the source for no bundle', async () => {
    const fetcher = serve();
    const stored = reader(indexOf(entries));
    const source = await open({ id: 'la-gram-bundled', sha256: bundledDigest() }, stored);

    expect(source.kind).toBe('bundled');
    expect(await source.fetch(CORE.ontologyIri)).toEqual({
      documentIri: CORE.ontologyIri, text: '# The core ontology\n', format: 'text/turtle', origin: 'bundled',
      location: CORE.path, role: CORE.role,
    });
    expect((await source.fetch(VERSIONED.versionIri!))?.location).toBe(VERSIONED.path);
    expect((await source.fetch(CATALOGUE_IRI))?.text).toBe('# The catalogue\n');
    expect(await source.fetch(EXTENSION + 'onto#')).toBeNull();
    expect(stored.index).not.toHaveBeenCalled();
    expect(stored.document).not.toHaveBeenCalled();
    // Only the page's own files were asked for, without credentials.
    expect(fetcher.mock.calls.map(call => String(call[0])).every(url => url.startsWith(ORIGIN + '/workspace/'))).toBe(true);
    expect(fetcher.mock.calls.every(call => (call as unknown as [string, RequestInit])[1].credentials === 'omit')).toBe(true);
  });

  it('gives the page\'s own bundled set to a model that has no version yet (Req 14.10)', async () => {
    serve();
    const source = await open(undefined);
    expect(source.kind).toBe('bundled');
    expect((await source.fetch(CORE.ontologyIri))?.text).toBe('# The core ontology\n');
    expect(await source.fetch(EXTENSION + 'onto#')).toBeNull();
  });

  it('answers the documents of the bundle a version pins, each checked against the index', async () => {
    const fetcher = serve();
    const index = indexOf(entries);
    const stored = reader(index);
    const source = await open({ id: BUNDLE, sha256: bundlePin(index) }, stored);

    expect(source.kind).toBe('chain');
    expect(stored.index).toHaveBeenCalledTimes(1);
    expect(stored.document).not.toHaveBeenCalled();
    // A document is answered under the IRI asked for, with or without its fragment, from the bundle's own file.
    for (const asked of [EXTENSION + 'onto#', EXTENSION + 'onto', EXTENSION + 'onto#Service']) {
      expect(await source.fetch(asked)).toEqual({
        documentIri: asked, text: new TextDecoder().decode(ONTO), format: 'text/turtle', origin: 'uploaded',
        location: 'extension-onto.ttl',
      });
    }
    expect(await source.fetch(EXTENSION + 'shapes#')).toMatchObject({
      format: 'application/trig', origin: 'uploaded', location: 'shapes/extension-shapes.TRIG',
    });
    expect(stored.document.mock.calls.map(call => call[0])).toEqual([sha(ONTO), sha(ONTO), sha(ONTO), sha(SHAPES)]);
    // Everything else still comes from the bundled set, and what neither has is not looked for anywhere else.
    expect((await source.fetch(CORE.ontologyIri))?.origin).toBe('bundled');
    const requests = fetcher.mock.calls.length;
    expect(await source.fetch(EXTENSION + 'notation#')).toBeNull();
    expect(await source.fetch('https://example.test/another/onto#')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(requests);
  });

  it('refuses a bundle that is not the one the version pins', async () => {
    serve();
    const index = indexOf(entries);
    const pin = bundlePin(index);
    const mismatch = 'The metamodel bundle "extension-1" does not match the pin of this version.';

    // The same documents under an index stored with other bytes, or under another name.
    await expect(open({ id: BUNDLE, sha256: pin }, reader(encode(new TextDecoder().decode(index) + '\n')))).rejects.toThrow(mismatch);
    await expect(open({ id: 'extension-2', sha256: pin }, reader(index))).rejects
      .toThrow('The metamodel bundle "extension-2" does not match the pin of this version.');

    // An index that lists another document, or the same ones differently.
    const changed = [entries[0], { ...entries[1], sha256: sha('other shapes') }];
    await expect(open({ id: BUNDLE, sha256: pin }, reader(indexOf(changed)))).rejects.toThrow(mismatch);
    await expect(open({ id: BUNDLE, sha256: bundlePin(indexOf(changed)) }, reader(indexOf(changed)))).rejects.toThrow(mismatch);
    expect((await open({ id: BUNDLE, sha256: bundlePin(indexOf(changed), changed) }, reader(indexOf(changed)))).kind).toBe('chain');
  });

  it('opens a bundle under the same pin beside the bundled set of another kernel (WD-78)', async () => {
    const index = indexOf(entries);
    const pin = bundlePin(index);
    serve(new Map([...bundledFiles, [CORE.path, encode('# The core ontology of a later kernel\n')]]));
    const source = await open({ id: BUNDLE, sha256: pin }, reader(index));

    expect(source.kind).toBe('chain');
    expect((await source.fetch(EXTENSION + 'onto#'))?.location).toBe('extension-onto.ttl');
    expect((await source.fetch(CORE.ontologyIri))?.text).toBe('# The core ontology of a later kernel\n');
  });

  it('opens a version pinned to an earlier bundled set the host names, on the set of the page (WD-77)', async () => {
    const earlier = bundledDigest(new Map([...bundledFiles, [CORE.path, encode('# The core ontology of an earlier kernel\n')]]));
    const refused = 'The metamodel manifest does not match the pinned bundle "la-gram-bundled".';
    serve();
    const stored = reader(indexOf(entries));
    const source = await open({ id: 'la-gram-bundled', sha256: earlier }, stored, [sha('another earlier set'), earlier]);

    expect(source.kind).toBe('bundled');
    expect((await source.fetch(CORE.ontologyIri))?.text).toBe('# The core ontology\n');
    expect(await source.fetch(EXTENSION + 'onto#')).toBeNull();
    expect(stored.index).not.toHaveBeenCalled();

    // A digest the host does not name is another set: not named at all, or a host that names other ones.
    await expect(open({ id: 'la-gram-bundled', sha256: earlier }, stored)).rejects.toThrow(refused);
    await expect(open({ id: 'la-gram-bundled', sha256: earlier }, stored, [sha('another earlier set')])).rejects.toThrow(refused);
    // What the host names are bundled sets. A bundle of a version's own is still read and checked against its pin.
    await expect(open({ id: BUNDLE, sha256: earlier }, undefined, [earlier])).rejects
      .toThrow('The metamodel manifest does not match the pinned bundle "extension-1".');
    await expect(open({ id: BUNDLE, sha256: earlier }, reader(indexOf(entries)), [earlier])).rejects
      .toThrow('The metamodel bundle "extension-1" does not match the pin of this version.');
  });

  it('reads no index the platform codec would refuse', async () => {
    serve();
    const invalid = 'The index of the metamodel bundle "extension-1" is invalid.';
    const repeated = 'The metamodel bundle "extension-1" repeats a document or replaces a bundled one.';
    const attempt = (index: Uint8Array, listed: readonly Entry[] = entries) =>
      open({ id: BUNDLE, sha256: bundlePin(index, listed) }, reader(index));

    for (const text of ['not an index', '[]', '{}', '{"documents": []}', '{"documents": {}}', '{"documents": ["extension-onto.ttl"]}'])
      await expect(attempt(encode(text))).rejects.toThrow(invalid);
    await expect(attempt(new Uint8Array([0x7b, 0xff, 0x7d]))).rejects.toThrow(invalid);
    await expect(attempt(indexOf(Array.from({ length: 257 }, (_, at) => ({ ...entries[0], iri: `${EXTENSION}part-${at}#` }))))).rejects.toThrow(invalid);
    await expect(attempt(encode(JSON.stringify({ documents: entries }) + ' '.repeat(1024 * 1024)))).rejects.toThrow(invalid);
    for (const entry of [
      { ...entries[0], iri: 'urn:example:onto' }, { ...entries[0], iri: EXTENSION + 'on to#' }, { ...entries[0], iri: 7 },
      { ...entries[0], path: 'extension-onto.json' }, { ...entries[0], path: '../extension-onto.ttl' },
      { ...entries[0], path: '/extension-onto.ttl' }, { ...entries[0], path: 'shapes//extension-onto.ttl' },
      { ...entries[0], path: 'extension onto.ttl' }, { ...entries[0], sha256: sha(ONTO).toUpperCase() },
      { ...entries[0], sha256: 'abc' }, { iri: entries[0].iri, path: entries[0].path }, null,
    ]) await expect(attempt(indexOf([entry, entries[1]]), [entries[1]])).rejects.toThrow(invalid);

    // One document per IRI, whatever its fragment, and none in place of a bundled document or the catalogue.
    for (const iri of [EXTENSION + 'shapes', CORE.ontologyIri, VERSIONED.versionIri!, CATALOGUE_IRI, CATALOGUE_IRI + '#']) {
      const listed = [{ ...entries[0], iri }, entries[1]];
      await expect(attempt(indexOf(listed), listed)).rejects.toThrow(repeated);
    }
  });

  it('refuses a document that is not the one its index pins', async () => {
    serve();
    const large = new Uint8Array(13 * 1024 * 1024);
    const oversized = new Uint8Array(16 * 1024 * 1024 + 1);
    const binary = new Uint8Array([0x23, 0xff, 0x0a]);
    const listed: Entry[] = [
      ...entries,
      { iri: EXTENSION + 'binary#', path: 'binary.ttl', sha256: sha(binary) },
      { iri: EXTENSION + 'oversized#', path: 'oversized.ttl', sha256: sha(oversized) },
      ...Array.from({ length: 5 }, (_, at) => ({ iri: `${EXTENSION}large-${at}#`, path: `large-${at}.ttl`, sha256: sha(large) })),
    ];
    const index = indexOf(listed);
    const stored = reader(index, new Map([
      [sha(ONTO), encode(new TextDecoder().decode(ONTO) + '# Changed after the bundle was sealed\n')],
      [sha(binary), binary], [sha(oversized), oversized], [sha(large), large],
    ]));
    const source = await open({ id: BUNDLE, sha256: bundlePin(index, listed) }, stored);

    await expect(source.fetch(EXTENSION + 'onto#')).rejects
      .toThrow('The pinned metamodel document "extension-onto.ttl" failed its SHA-256 or size check.');
    // A refusal of the source keeps what the source said, so that a lost sign-in is still recognised.
    await expect(source.fetch(EXTENSION + 'shapes#')).rejects.toThrow('not listed');
    await expect(source.fetch(EXTENSION + 'binary#')).rejects.toThrow('The pinned metamodel document "binary.ttl" is not UTF-8.');
    await expect(source.fetch(EXTENSION + 'oversized#')).rejects.toThrow('failed its SHA-256 or size check');
    // The documents read from one bundle stay within the codec's limit for a bundle.
    for (let at = 0; at < 4; at++) expect((await source.fetch(`${EXTENSION}large-${at}#`))?.location).toBe(`large-${at}.ttl`);
    expect((await source.fetch(EXTENSION + 'large-0#'))?.location).toBe('large-0.ttl');
    await expect(source.fetch(EXTENSION + 'large-4#')).rejects.toThrow('The pinned metamodel document "large-4.ttl" failed its SHA-256 or size check.');
  }, 30_000);

  it('opens no other pin where the source stores no bundles, and asks for none under the bundled name', async () => {
    serve();
    const index = indexOf(entries);
    const pin = bundlePin(index);
    await expect(open({ id: BUNDLE, sha256: pin })).rejects.toThrow('The metamodel manifest does not match the pinned bundle "extension-1".');
    const stored = reader(index);
    await expect(open({ id: 'la-gram-bundled', sha256: pin }, stored)).rejects
      .toThrow('The metamodel manifest does not match the pinned bundle "la-gram-bundled".');
    expect(stored.index).not.toHaveBeenCalled();
    await expect(open({ id: BUNDLE, sha256: 'not-a-digest' }, stored)).rejects.toThrow('The metamodel bundle pin has an invalid SHA-256 digest.');
    const refusal = Object.assign(new Error('The requested resource was not found.'), { status: 404 });
    await expect(open({ id: BUNDLE, sha256: pin }, { ...stored, index: async () => { throw refusal; } })).rejects.toBe(refusal);
  });
});

describe('the documents of a stored bundle, to edit its next revision (Req 14.2)', () => {
  it('reads every document the index lists, each as it is stored', async () => {
    // A byte order mark is part of what is stored: the text handed on is the document.
    const marked = encode('\uFEFF# A document that starts with a byte order mark\n');
    const listed = [...entries, { iri: EXTENSION + 'tax#', path: 'extension-tax.ttl', sha256: sha(marked) }];
    const index = indexOf(listed);
    const stored = reader(index, new Map([...documents, [sha(marked), marked]]));

    expect(await readPinnedDocuments({ id: BUNDLE, sha256: bundlePin(index, listed) }, stored)).toEqual([
      { ...entries[0], text: new TextDecoder().decode(ONTO) },
      { ...entries[1], text: new TextDecoder().decode(SHAPES) },
      { ...listed[2], text: '\uFEFF# A document that starts with a byte order mark\n' },
    ]);
    expect(stored.index).toHaveBeenCalledTimes(1);
    expect(stored.document.mock.calls.map(call => call[0])).toEqual([sha(ONTO), sha(SHAPES), sha(marked)]);
  });

  it('refuses another bundle than the pinned one, and a document that is not the one listed', async () => {
    const index = indexOf(entries);
    const pin = bundlePin(index);
    // Neither the bundled set's name nor a malformed pin is asked for.
    const unasked = reader(index);
    for (const invalid of [{ id: 'la-gram-bundled', sha256: pin }, { id: '../' + BUNDLE, sha256: pin }, { id: BUNDLE, sha256: 'not-a-digest' }])
      await expect(readPinnedDocuments(invalid, unasked), JSON.stringify(invalid)).rejects.toThrow('The metamodel bundle pin is invalid.');
    expect(unasked.index).not.toHaveBeenCalled();

    // An index that is not the pin's: no document of it is read.
    const other = reader(index);
    await expect(readPinnedDocuments({ id: BUNDLE, sha256: 'a'.repeat(64) }, other)).rejects
      .toThrow('The metamodel bundle "extension-1" does not match its pin.');
    await expect(readPinnedDocuments({ id: 'extension-2', sha256: pin }, other)).rejects.toThrow('does not match its pin');
    expect(other.document).not.toHaveBeenCalled();
    await expect(readPinnedDocuments({ id: BUNDLE, sha256: pin }, reader(encode('{"documents": []}\n')))).rejects
      .toThrow('The index of the metamodel bundle "extension-1" is invalid.');

    // Other bytes under a listed digest, and bytes that are no text.
    const changed = new Map([[sha(ONTO), encode('# Another ontology\n')], [sha(SHAPES), SHAPES]]);
    await expect(readPinnedDocuments({ id: BUNDLE, sha256: pin }, reader(index, changed))).rejects
      .toThrow('The pinned metamodel document "extension-onto.ttl" failed its SHA-256 or size check.');
    const binary = new Uint8Array([0xff, 0xfe, 0xfd]);
    const listed = [{ iri: EXTENSION + 'binary#', path: 'binary.ttl', sha256: sha(binary) }];
    await expect(readPinnedDocuments({ id: BUNDLE, sha256: bundlePin(indexOf(listed), listed) },
      reader(indexOf(listed), new Map([[sha(binary), binary]])))).rejects.toThrow('The pinned metamodel document "binary.ttl" is not UTF-8.');
    // A refusal of the source keeps what the source said, so that a lost sign-in is still recognised.
    await expect(readPinnedDocuments({ id: BUNDLE, sha256: pin }, reader(index, new Map()))).rejects.toThrow('not listed');
  });
});
