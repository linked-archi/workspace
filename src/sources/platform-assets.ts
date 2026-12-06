import type { AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import {
  assetUrl, BUNDLED_CATALOGUE_PATH, CATALOGUE_IRI, getAssetByIri,
} from '@linked.archi/kernel/metamodel-manager/bundled-assets.js';

const SHA256 = /^[0-9a-f]{64}$/;
const PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

/** Load the version's pinned assets through the kernel's bundled document registry (Req 2.3). */
export async function makePlatformAssetSource(
  pin: { id: string; sha256: string },
  { assetManifestUrl, assetBase, signal }: { assetManifestUrl: string; assetBase: string; signal?: AbortSignal },
): Promise<AssetSource> {
  if (!SHA256.test(pin.sha256)) throw new Error('The metamodel bundle pin has an invalid SHA-256 digest.');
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
    const segments = path.split('/');
    if (segments.some(segment => !PATH_SEGMENT.test(segment) || segment === '.' || segment === '..')
      || typeof digest !== 'string' || !SHA256.test(digest)) {
      throw new Error('The pinned metamodel manifest has an invalid file path or digest.');
    }
    files.set(path, digest);
  }
  const canonical = [...files.keys()].sort().map(path => `${path}\t${files.get(path)}\n`).join('');
  if (await sha256(new TextEncoder().encode(canonical)) !== pin.sha256) {
    throw new Error(`The metamodel manifest does not match the pinned bundle "${pin.id}".`);
  }

  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  return {
    kind: 'bundled',
    async fetch(documentIri) {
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
