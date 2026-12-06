import type { Quad } from '@rdfjs/types';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { quadKey } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { EditableModel } from '../model/editor-session';
import type { PlatformSourceConfig } from '../config';
import { digest, openLocal } from './local-source';
import { makePlatformAssetSource } from './platform-assets';
import {
  MODEL_SOURCE_INTERFACE_VERSION,
  type ModelRef, type ModelSource, type ModelSummary, type OpenModel, type PlatformBranch,
  type PlatformReview, type SourceCapabilities, type VersionRef,
} from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const SHA = /^[a-f0-9]{64}$/;
const ROLES = ['model', 'semantic', 'views', 'provenance'];
const TRIG = 'application/trig';

interface VersionManifest {
  readonly id: string;
  readonly modelId: string;
  readonly modelIri: string;
  readonly assetBundle: { readonly id: string; readonly sha256: string };
  readonly graphs: readonly { readonly role: string; readonly iri: string }[];
  readonly sha256: string;
  readonly complete: boolean;
}

class PlatformError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

function opaqueId(id: string): string {
  if (!ID.test(id)) throw new Error('The platform identifier is invalid.');
  return id;
}

function appUrl(path: string, directory = false): URL {
  const url = new URL(path, document.baseURI);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== location.origin ||
      url.username || url.password || url.search || url.hash)
    throw new Error('Use a same-origin URL for the platform API and pinned assets.');
  if (directory && !url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

async function verifiedRdf(response: Response, sha256: string): Promise<string> {
  if (!SHA.test(sha256) || response.headers.get('Content-Type')?.split(';')[0] !== TRIG)
    throw new Error('The platform did not return a checksummed TriG document.');
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('') !== sha256)
    throw new Error('The RDF differs from its platform digest.');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function indexedQuads(text: string, graphs: ReadonlySet<string>): Map<string, Quad> {
  const map = new Map<string, Quad>();
  for (const quad of parseModelText(text, TRIG)) {
    if (quad.graph.termType !== 'NamedNode' || !graphs.has(quad.graph.value))
      throw new Error('The RDF includes a graph outside its version manifest.');
    map.set(quadKey(quad), quad);
  }
  return map;
}

function difference(before: ReadonlyMap<string, Quad>, after: ReadonlyMap<string, Quad>): Quad[] {
  return Array.from(before).filter(([key]) => !after.has(key)).map(([, quad]) => quad);
}

/** W05 uses the same workspace editor for each qualified backend. Storage identity stays in the source. */
export class PlatformModelSource implements ModelSource {
  readonly interfaceVersion = MODEL_SOURCE_INTERFACE_VERSION;
  readonly sourceId?: string;
  private readonly modelUrl: string;
  private readonly assetManifestUrl: string;
  private readonly assetBase: string;

  constructor(private readonly config: PlatformSourceConfig,
    private readonly token: () => Promise<string | null>, private readonly locale?: string) {
    this.modelUrl = new URL(`tenants/${opaqueId(config.tenantId)}/models/${opaqueId(config.modelId)}`,
      appUrl(config.url, true)).href;
    this.assetManifestUrl = appUrl(config.assetManifestUrl).href;
    this.assetBase = appUrl(config.assetBase, true).href;
    this.sourceId = config.sourceId && JSON.stringify([this.modelUrl, config.sourceId]);
  }

  async capabilities(): Promise<SourceCapabilities> {
    return {
      write: this.config.access === 'propose' ? 'propose' : 'none', publish: this.config.access === 'publish',
      administer: false, history: false, comments: false, todos: false, resources: false, serverQuery: false, live: false,
    };
  }

  private async request(path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    const token = await this.token();
    const response = await fetch(this.modelUrl + path, {
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      redirect: 'error', cache: 'no-store', credentials: 'omit', signal,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => undefined) as { code?: string; message?: string } | undefined;
      throw new PlatformError(response.status, error?.code ?? '', error?.message ?? `The platform returned HTTP ${response.status}.`);
    }
    return response;
  }

  private async json<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await this.request(path, body, signal);
    return response.json() as Promise<T>;
  }

  private async branches(signal?: AbortSignal): Promise<readonly PlatformBranch[]> {
    const { branches } = await this.json<{ branches: PlatformBranch[] }>('/branches', undefined, signal);
    if (!Array.isArray(branches) || branches.some(branch => !ID.test(branch.id) || !ID.test(branch.headVersion) ||
      branch.modelId !== this.config.modelId || typeof branch.name !== 'string'))
      throw new Error('The platform returned invalid branch metadata.');
    return branches;
  }

  private async branch(id?: string, signal?: AbortSignal): Promise<PlatformBranch> {
    if (id) {
      const branch = await this.json<PlatformBranch>(`/branches/${opaqueId(id)}`, undefined, signal);
      if (branch.id !== id || branch.modelId !== this.config.modelId || !ID.test(branch.headVersion))
        throw new Error('The branch does not match the requested model.');
      return branch;
    }
    const name = this.config.branch ?? 'main';
    const branch = (await this.branches(signal)).find(item => item.name === name);
    if (!branch) throw new Error(`The platform model has no branch named ${name}.`);
    return branch;
  }

  private async version(id: string, signal?: AbortSignal): Promise<VersionManifest> {
    const manifest = await this.json<VersionManifest>(`/versions/${opaqueId(id)}`, undefined, signal);
    if (manifest.id !== id || manifest.modelId !== this.config.modelId || typeof manifest.modelIri !== 'string' ||
      !SHA.test(manifest.sha256) || !manifest.assetBundle || !ID.test(manifest.assetBundle.id) ||
      !SHA.test(manifest.assetBundle.sha256) || !Array.isArray(manifest.graphs) ||
      manifest.graphs.some(graph => !ROLES.includes(graph.role) || typeof graph.iri !== 'string') ||
      new Set(manifest.graphs.map(graph => graph.role)).size !== manifest.graphs.length ||
      new Set(manifest.graphs.map(graph => graph.iri)).size !== manifest.graphs.length)
      throw new Error('The platform returned an invalid version manifest.');
    return manifest;
  }

  private async versionRdf(manifest: VersionManifest, signal?: AbortSignal): Promise<string> {
    const response = await this.request(`/versions/${manifest.id}/rdf`, undefined, signal);
    return verifiedRdf(response, manifest.sha256);
  }

  async listModels(): Promise<readonly ModelSummary[]> {
    const branch = await this.branch();
    const manifest = await this.version(branch.headVersion);
    return [{ ref: { iri: manifest.modelIri, branchId: branch.id }, label: this.config.modelId, latest: { id: manifest.id } }];
  }

  async open(model: ModelRef, version?: VersionRef): Promise<OpenModel> {
    const lifetime = new AbortController();
    const signal = lifetime.signal;
    let editor: EditableModel | undefined;
    try {
      const branch = await this.branch(model.branchId, signal);
      const base = Object.freeze({ id: version?.id ?? branch.headVersion });
      const manifest = await this.version(base.id, signal);
      if (manifest.modelIri !== model.iri) throw new Error('The RDF version belongs to a different model.');
      if (manifest.complete !== true || manifest.graphs.length !== ROLES.length)
        throw new Error('This source requires a complete model snapshot to open in the workspace.');
      const graphs = new Set(manifest.graphs.map(graph => graph.iri));
      const [trig, assetSource] = await Promise.all([
        this.versionRdf(manifest, signal),
        makePlatformAssetSource(manifest.assetBundle, { assetManifestUrl: this.assetManifestUrl, assetBase: this.assetBase, signal }),
      ]);
      const exact = indexedQuads(trig, graphs);
      editor = await EditableModel.open(trig, `${this.config.modelId}.trig`, {
        assetSource, assetBase: this.assetBase, locale: this.locale,
      });
      if (!editor.writable || editor.iri !== manifest.modelIri)
        throw new Error('The pinned assets could not open this model for interoperable editing.');
      const current = editor;
      const normalized = indexedQuads(current.serialize('trig'), graphs);
      const local = await openLocal(current);
      const ref = { iri: manifest.modelIri, branchId: branch.id };
      return {
        ...local, ref, base, get label() { return current.label; },
        readOnly: base.id !== branch.headVersion,
        platform: {
          branch, assetBundle: manifest.assetBundle,
          branches: () => this.branches(signal),
          review: id => this.loadReview(id, manifest, signal),
          publish: async review => {
            if (review.branchId !== branch.id || review.state !== 'ready' || !review.candidateSha256)
              throw new Error('Open the branch for this ready review before publishing it.');
            const published = await this.json<VersionManifest>(`/reviews/${opaqueId(review.id)}/publish`, {
              expectedHeadVersion: review.targetVersion, candidateSha256: review.candidateSha256,
            }, signal);
            if (published.modelId !== manifest.modelId || published.sha256 !== review.candidateSha256)
              throw new Error('The publication response does not match the reviewed model and digest.');
            return { id: opaqueId(published.id) };
          },
          previewMerge: async source => {
            const review = await this.json<PlatformReview>(`/branches/${branch.id}/merges`, {
              sourceBranchId: source.id, sourceVersion: source.headVersion, expectedHeadVersion: base.id,
            }, signal);
            return this.loadReview(review.id, manifest, signal);
          },
        },
        submit: async change => {
          if (signal.aborted || this.config.access !== 'propose' || base.id !== branch.headVersion ||
              change.model.iri !== ref.iri || change.intent !== 'propose')
            return { status: 'refused', reason: 'This open version cannot submit a proposal.' };
          if (change.base.id !== base.id ||
              change.trig !== current.changeSet(change.id) || await digest(change.trig) !== change.sha256 ||
              change.trig !== current.changeSet(change.id))
            return { status: 'refused', reason: 'The proposal differs from the open draft.' };
          const working = indexedQuads(current.serialize('trig'), graphs);
          // Only user edits are sent. Opening an older file may add local layout or legacy repairs.
          const removed = difference(normalized, working);
          if (removed.some(quad => !exact.has(quadKey(quad))))
            return { status: 'refused', reason: 'This edit depends on a local normalization absent from the source version.' };
          const added = difference(working, normalized).filter(quad => !exact.has(quadKey(quad)));
          if (!removed.length && !added.length) return { status: 'refused', reason: 'The draft has no RDF changes to submit.' };
          const part = async (quads: Quad[]) => {
            const text = quads.length ? current.io.serializeQuads(quads, ref.iri, 'trig') : '';
            return { trig: text, sha256: await digest(text) };
          };
          const [removedPart, addedPart] = await Promise.all([part(removed), part(added)]);
          try {
            const review = await this.json<PlatformReview>(`/branches/${branch.id}/change-sets`, {
              baseVersion: base.id, removed: removedPart, added: addedPart, origin: 'workspace',
              ...(change.message ? { message: change.message } : {}),
            }, signal);
            return { status: 'proposed', reviewId: opaqueId(review.id) };
          } catch (error) {
            if (error instanceof PlatformError && error.code === 'head_changed') {
              const head = await this.branch(branch.id, signal);
              return { status: 'conflict', newer: { id: head.headVersion, label: head.name } };
            }
            throw error;
          }
        },
        close: async () => { lifetime.abort(); await local.close(); },
      };
    } catch (failure) {
      lifetime.abort();
      editor?.dispose();
      throw failure;
    }
  }

  private async loadReview(id: string, opened: VersionManifest, signal: AbortSignal) {
    const path = `/reviews/${opaqueId(id)}`;
    const review = await this.json<PlatformReview>(path, undefined, signal);
    if (review.id !== id || review.modelId !== opened.modelId ||
        !['ready', 'blocked', 'conflicted'].includes(review.state))
      throw new Error('The review does not belong to this model.');
    if (review.state !== 'ready') return { review };
    const target = await this.version(review.targetVersion, signal);
    if (target.assetBundle.id !== opened.assetBundle.id || target.assetBundle.sha256 !== opened.assetBundle.sha256)
      throw new Error('Open the pinned metamodel bundle for the review before inspecting it.');
    const [before, after] = await Promise.all([
      this.versionRdf(target, signal),
      this.request(path + '/rdf', undefined, signal).then(response => verifiedRdf(response, review.candidateSha256 ?? '')),
    ]);
    const graphs = new Set(target.graphs.map(graph => graph.iri));
    const left = indexedQuads(before, graphs);
    const right = indexedQuads(after, graphs);
    return { review, added: difference(right, left), removed: difference(left, right) };
  }
}
