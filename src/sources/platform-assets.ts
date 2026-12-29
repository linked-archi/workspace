import {
  dereferenceUrl, detectFormat, type AssetDocument, type AssetSource,
} from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import {
  assetUrl, BUNDLED_ASSETS, BUNDLED_CATALOGUE_PATH, CATALOGUE_IRI, getAssetByIri,
} from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';

const SHA256 = /^[0-9a-f]{64}$/;
const PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;
// The platform's name for the asset set every installation ships. A version pinned to it has no bundle of its own.
const BUNDLED_SET = 'la-gram-bundled';
const BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const DOCUMENT_IRI = /^https?:\/\/[^\s]+$/u;
const DOCUMENT_PATH = /\.(?:ttl|trig|nt|nq)$/i;
const DOCUMENT_LIMIT = 256;
const INDEX_BYTES = 1024 * 1024;
const DOCUMENT_BYTES = 16 * 1024 * 1024;
const BUNDLE_BYTES = 64 * 1024 * 1024;

/**
 * What a model source that stores metamodel bundles answers for the version being opened (Req 2.3): the
 * index of the bundle the version pins, byte for byte, and one document by the SHA-256 the index gives it.
 */
export interface PinnedBundleReader {
  index(): Promise<ArrayBuffer>;
  document(sha256: string): Promise<ArrayBuffer>;
}

interface BundleDocument { readonly iri: string; readonly path: string; readonly sha256: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safePath(path: string): boolean {
  return path.split('/').every(segment => PATH_SEGMENT.test(segment) && segment !== '.' && segment !== '..');
}

function sameOriginUrl(value: string): URL {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.origin !== location.origin) {
    throw new Error('Pinned metamodel assets require same-origin HTTP URLs.');
  }
  return url;
}

async function sha256(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Read a bundle's index under the rules of the platform's model codec and compute the bundle's pin, which
 * covers the bundle's identifier, the index bytes and every entry. A tool that computes another pin than the
 * version's has been given another metamodel (Req 2.3). The pin does not cover the bundled set the bundle is
 * loaded beside, so a kernel release leaves a published set its identifier (WD-78).
 */
async function readBundle(id: string, index: ArrayBuffer) {
  const invalid = () => new Error(`The index of the metamodel bundle "${id}" is invalid.`);
  if (index.byteLength > INDEX_BYTES) throw invalid();
  let manifest: unknown;
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(index));
  } catch {
    throw invalid();
  }
  if (!isRecord(manifest) || !Array.isArray(manifest.documents) || !manifest.documents.length ||
      manifest.documents.length > DOCUMENT_LIMIT) throw invalid();

  const builtIn = new Set([CATALOGUE_IRI, ...BUNDLED_ASSETS.flatMap(asset => [asset.ontologyIri, asset.versionIri])]
    .flatMap(iri => iri ? [dereferenceUrl(iri)] : []));
  const documents = new Map<string, BundleDocument>();
  const entries: string[] = [];
  for (const entry of manifest.documents as unknown[]) {
    if (!isRecord(entry) || typeof entry.iri !== 'string' || !DOCUMENT_IRI.test(entry.iri) ||
        typeof entry.path !== 'string' || !DOCUMENT_PATH.test(entry.path) || !safePath(entry.path) ||
        typeof entry.sha256 !== 'string' || !SHA256.test(entry.sha256)) throw invalid();
    const key = dereferenceUrl(entry.iri);
    if (builtIn.has(key) || documents.has(key))
      throw new Error(`The metamodel bundle "${id}" repeats a document or replaces a bundled one.`);
    documents.set(key, { iri: entry.iri, path: entry.path, sha256: entry.sha256 });
    entries.push(`${entry.iri}\t${entry.path}\t${entry.sha256}\n`);
  }
  const pin = await sha256(new TextEncoder().encode(
    ['linked-archi.model-assets/v2', id, await sha256(index), entries.sort().join('')].join('\n')));
  return { pin, documents };
}

/** A document of a stored bundle, read whole: its IRI, the path the index gives it, its digest and its text. */
export interface PinnedDocument {
  readonly iri: string;
  readonly path: string;
  readonly sha256: string;
  readonly text: string;
}

/**
 * Every document of a bundle a source stores, to hand to an editor of its next revision (Req 14.2, PD-21). The
 * index is read under the codec's rules and has to be the pin's, and each document the SHA-256 the index gives
 * it, within the codec's sizes: what is edited is what the platform keeps. A byte order mark stays in the text,
 * so that a document handed on is the one stored. The documents come in the index's order.
 */
export async function readPinnedDocuments(pin: { id: string; sha256: string }, reader: PinnedBundleReader): Promise<readonly PinnedDocument[]> {
  if (pin.id === BUNDLED_SET || !BUNDLE_ID.test(pin.id) || !SHA256.test(pin.sha256))
    throw new Error('The metamodel bundle pin is invalid.');
  const bundle = await readBundle(pin.id, await reader.index());
  if (bundle.pin !== pin.sha256) throw new Error(`The metamodel bundle "${pin.id}" does not match its pin.`);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const documents: PinnedDocument[] = [];
  let total = 0;
  for (const entry of bundle.documents.values()) {
    const bytes = await reader.document(entry.sha256);
    total += bytes.byteLength;
    if (bytes.byteLength > DOCUMENT_BYTES || total > BUNDLE_BYTES || await sha256(bytes) !== entry.sha256)
      throw new Error(`The pinned metamodel document "${entry.path}" failed its SHA-256 or size check.`);
    let text: string;
    try {
      text = decoder.decode(bytes);
    } catch {
      throw new Error(`The pinned metamodel document "${entry.path}" is not UTF-8.`);
    }
    documents.push({ ...entry, text });
  }
  return documents;
}

/**
 * Load the version's pinned assets through the kernel's bundled document registry (Req 2.3). A version pinned
 * to a bundle of its own also gets that bundle's documents, from a source that stores bundles. A version
 * pinned to the bundled set of an earlier kernel release opens on the page's set where the host names that
 * earlier set in `earlier`: the host reads such a version with the set it has, and says so (WD-77).
 *
 * Without a pin, the page's own bundled set is loaded. A model that is being added has no version yet, and the
 * platform pins it to its bundled set when it stores the model (Req 14.10).
 */
export async function makePlatformAssetSource(
  pin: { id: string; sha256: string } | undefined,
  { assetManifestUrl, assetBase, signal, extension, earlier = [] }: {
    assetManifestUrl: string; assetBase: string; signal?: AbortSignal; extension?: PinnedBundleReader;
    earlier?: readonly string[];
  },
): Promise<AssetSource> {
  if (pin && !SHA256.test(pin.sha256)) throw new Error('The metamodel bundle pin has an invalid SHA-256 digest.');
  const manifestUrl = sameOriginUrl(assetManifestUrl);
  const base = sameOriginUrl(assetBase);
  if (!base.pathname.endsWith('/') || base.search || base.hash) {
    throw new Error('The pinned metamodel asset base must be a directory URL ending in /.');
  }

  const request: RequestInit = { mode: 'same-origin', credentials: 'omit', redirect: 'error', cache: 'no-store', signal };
  const response = await fetch(manifestUrl, request);
  if (!response.ok) throw new Error(`The pinned metamodel manifest could not be loaded (HTTP ${response.status}).`);
  const body: unknown = await response.json();
  if (!isRecord(body) || !isRecord(body.files)) throw new Error('The pinned metamodel manifest has no file map.');

  const files = new Map<string, string>();
  for (const [path, digest] of Object.entries(body.files)) {
    if (!safePath(path) || typeof digest !== 'string' || !SHA256.test(digest)) {
      throw new Error('The pinned metamodel manifest has an invalid file path or digest.');
    }
    files.set(path, digest);
  }
  const canonical = [...files.keys()].sort().map(path => `${path}\t${files.get(path)}\n`).join('');
  const bundled = await sha256(new TextEncoder().encode(canonical));

  let documents: ReadonlyMap<string, BundleDocument> | undefined;
  // The bundled set by another digest than the page's own is the set of an earlier kernel the host reads with this one.
  const earlierSet = pin?.id === BUNDLED_SET && bundled !== pin.sha256 && earlier.includes(pin.sha256);
  if (pin && bundled !== pin.sha256 && !earlierSet) {
    // Another pin than the page's own set: the bundle of this version, where the source stores bundles.
    if (!extension || pin.id === BUNDLED_SET || !BUNDLE_ID.test(pin.id))
      throw new Error(`The metamodel manifest does not match the pinned bundle "${pin.id}".`);
    const bundle = await readBundle(pin.id, await extension.index());
    if (bundle.pin !== pin.sha256) throw new Error(`The metamodel bundle "${pin.id}" does not match the pin of this version.`);
    documents = bundle.documents;
  }

  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  // The codec's limits: each document, and all the documents of the bundle that were read.
  const sizes = new Map<string, number>();
  async function pinnedDocument(entry: BundleDocument, documentIri: string): Promise<AssetDocument> {
    const refused = () => new Error(`The pinned metamodel document "${entry.path}" failed its SHA-256 or size check.`);
    const bytes = await extension!.document(entry.sha256);
    if (bytes.byteLength > DOCUMENT_BYTES || await sha256(bytes) !== entry.sha256) throw refused();
    let total = bytes.byteLength;
    for (const [iri, size] of sizes) if (iri !== entry.iri) total += size;
    if (total > BUNDLE_BYTES) throw refused();
    sizes.set(entry.iri, bytes.byteLength);
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new Error(`The pinned metamodel document "${entry.path}" is not UTF-8.`);
    }
    // As the codec answers it: under the IRI asked for, read from the bundle's own file.
    return { documentIri, text, format: detectFormat(null, entry.path), origin: 'uploaded', location: entry.path };
  }

  return {
    kind: documents ? 'chain' : 'bundled',
    async fetch(documentIri) {
      const pinned = documents?.get(dereferenceUrl(documentIri));
      if (pinned) return pinnedDocument(pinned, documentIri);

      const asset = getAssetByIri(documentIri);
      const path = documentIri === CATALOGUE_IRI ? BUNDLED_CATALOGUE_PATH : asset?.path;
      if (!path) return null;
      const expected = files.get(path);
      if (!expected) throw new Error(`The pinned metamodel manifest is missing "${path}".`);

      const file = await fetch(assetUrl(path, { baseUrl: base.href }), request);
      if (!file.ok) throw new Error(`The pinned metamodel file "${path}" could not be loaded (HTTP ${file.status}).`);
      const bytes = await file.arrayBuffer();
      if (await sha256(bytes) !== expected) {
        throw new Error(`The pinned metamodel file "${path}" failed its SHA-256 check.`);
      }
      return {
        documentIri,
        text: decoder.decode(bytes),
        format: 'text/turtle',
        origin: 'bundled',
        location: path,
        role: asset?.role,
      };
    },
  };
}
