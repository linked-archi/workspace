import type { Quad } from '@rdfjs/types';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { IRI } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { quadKey } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { EditableModel } from '../model/editor-session';
import type { PlatformSourceConfig } from '../config';
import { digest, openLocal } from './local-source';
import { makePlatformAssetSource } from './platform-assets';
import {
  MODEL_SOURCE_INTERFACE_VERSION,
  type ModelRef, type ModelSource, type ModelSummary, type OpenModel, type PlatformBranch, type PlatformGraphRole,
  type PlatformReview, type PlatformReviewSummary, type ReviewPolicy, type WorkspaceReviewSettings, type SourceCapabilities, type VersionRef,
} from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const SHA = /^[a-f0-9]{64}$/;
const ROLES: readonly PlatformGraphRole[] = ['model', 'semantic', 'views', 'provenance'];
const TRIG = 'application/trig';
const CSRF_HEADER = /^x-[a-z0-9-]+$/i;
const INVALID_CSRF_TOKEN = /[^\x21-\x7e]/;
const SESSION_CHANGED = 'The platform sign-in changed. Reopen the workspace for the current account.';
const SCOPED_READ_ONLY = 'This graph scope is read-only in Workspace.';
const MAX_RESOLUTION_GROUPS = 128;
const POLICIES: readonly ReviewPolicy[] = ['four-eyes', 'self-publish', 'optional'];
const REVIEW_STATES: readonly PlatformReviewSummary['state'][] = ['ready', 'blocked', 'conflicted', 'stale', 'published'];

interface VersionManifest {
  readonly id: string;
  readonly modelId: string;
  readonly modelIri: string;
  readonly assetBundle: { readonly id: string; readonly sha256: string };
  readonly graphs: readonly { readonly role: PlatformGraphRole; readonly iri: string }[];
  readonly sha256: string;
  readonly complete: boolean;
}

interface PlatformSession {
  readonly issuer: string;
  readonly subject: string;
  readonly csrfHeader: string;
  readonly csrfToken: string;
}

class PlatformError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly read: boolean) { super(message); }
}

export class PlatformScopeError extends Error {}

export function isPlatformAccessLost(failure: unknown): boolean {
  return failure instanceof PlatformScopeError ||
    (failure instanceof PlatformError && failure.read && [401, 403, 404].includes(failure.status));
}

function opaqueId(id: string): string {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('The platform identifier is invalid.');
  return id;
}

function reviewResolution(review: PlatformReview): PlatformReview['resolution'] {
  const resolution = review.resolution;
  if (resolution === undefined) return;
  if (!resolution || review.state !== 'conflicted' || typeof review.sourceVersion !== 'string' ||
      !ID.test(review.sourceVersion) || typeof resolution.sourceBranchId !== 'string' ||
      !ID.test(resolution.sourceBranchId) || typeof resolution.sourceHeadVersion !== 'string' ||
      !ID.test(resolution.sourceHeadVersion) || !Array.isArray(review.conflicts) ||
      !Array.isArray(resolution.groups) || resolution.groups.length === 0 ||
      resolution.groups.length > MAX_RESOLUTION_GROUPS) {
    throw new Error('The platform returned invalid merge choices.');
  }
  const covered = new Set<number>();
  const seen = new Set<string>();
  for (const group of resolution.groups) {
    if (!group || typeof group.id !== 'string' || !SHA.test(group.id) || seen.has(group.id) ||
        !Array.isArray(group.conflictIndexes) || !group.conflictIndexes.length ||
        !Array.isArray(group.target) || group.target.some((line: unknown) => typeof line !== 'string') ||
        !Array.isArray(group.source) || group.source.some((line: unknown) => typeof line !== 'string')) {
      throw new Error('The platform returned invalid merge choices.');
    }
    for (const index of group.conflictIndexes) {
      if (!Number.isInteger(index) || index < 0 || index >= review.conflicts.length || covered.has(index)) {
        throw new Error('The platform returned invalid merge choices.');
      }
      covered.add(index);
    }
    seen.add(group.id);
  }
  if (covered.size !== review.conflicts.length) throw new Error('The platform returned invalid merge choices.');
  return resolution;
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
  const result: Quad[] = [];
  for (const [key, quad] of before) if (!after.has(key)) result.push(quad);
  return result;
}

/** W05 uses the same workspace editor for each qualified backend. Storage identity stays in the source. */
export class PlatformModelSource implements ModelSource {
  readonly interfaceVersion = MODEL_SOURCE_INTERFACE_VERSION;
  readonly sourceId?: string;
  private readonly modelUrl: string;
  private readonly tenantUrl: string;
  private policyAdvertised = false;
  private readonly assetManifestUrl: string;
  private readonly assetBase: string;
  private readonly sessionUrl?: string;
  private sessionIdentity?: string;
  private sessionChanged = false;

  constructor(private readonly config: PlatformSourceConfig,
    private readonly token: () => Promise<string | null>, private readonly locale?: string) {
    const apiBase = appUrl(config.url, true);
    this.tenantUrl = new URL(`tenants/${opaqueId(config.tenantId)}`, apiBase).href;
    this.modelUrl = `${this.tenantUrl}/models/${opaqueId(config.modelId)}`;
    this.assetManifestUrl = appUrl(config.assetManifestUrl).href;
    this.assetBase = appUrl(config.assetBase, true).href;
    if (config.authentication === 'session') {
      this.sessionUrl = new URL('session', apiBase).href;
    } else if (config.authentication === 'bearer' || config.authentication === undefined) {
      this.sourceId = config.sourceId && JSON.stringify([this.modelUrl, config.sourceId]);
    } else {
      throw new Error('Use bearer or session authentication for the platform API.');
    }
  }

  async capabilities(): Promise<SourceCapabilities> {
    let propose = this.allows('propose');
    let publish = this.allows('publish');
    let administer = false;
    let reviewSettings: WorkspaceReviewSettings | undefined;
    if (this.sessionUrl) {
      const access = await this.json<{ propose: boolean; publish: boolean; reviewPolicy?: ReviewPolicy;
        workspaceId?: string; manageReviewPolicy?: boolean; directSave?: boolean }>('/editing-access');
      if (typeof access?.propose !== 'boolean' || typeof access.publish !== 'boolean')
        throw new Error('The platform returned invalid editing access.');
      propose = propose && access.propose;
      publish = publish && access.publish;
      if (access.reviewPolicy !== undefined) {
        if (!POLICIES.includes(access.reviewPolicy) || typeof access.workspaceId !== 'string' ||
            typeof access.directSave !== 'boolean' || typeof access.manageReviewPolicy !== 'boolean')
          throw new Error('The platform returned invalid workspace review settings.');
        this.policyAdvertised = true;
        administer = this.config.access === undefined && access.manageReviewPolicy;
        reviewSettings = { workspaceId: opaqueId(access.workspaceId), policy: access.reviewPolicy,
          directSave: propose && access.directSave && access.reviewPolicy === 'optional' };
      }
    }
    return {
      write: propose ? 'propose' : 'none', publish,
      administer, ...(reviewSettings ? { reviewSettings } : {}), history: false, comments: false, todos: false, resources: false, serverQuery: false, live: false,
    };
  }

  private allows(action: 'propose' | 'publish'): boolean {
    return this.config.access === action || (this.sessionUrl !== undefined && this.config.access === undefined);
  }

  private async session(url: string, signal?: AbortSignal): Promise<PlatformSession> {
    if (this.sessionChanged) throw new PlatformScopeError(SESSION_CHANGED);
    const response = await this.fetchPlatform(url, { credentials: 'same-origin', mode: 'same-origin', signal });
    const session = await response.json() as PlatformSession | null;
    if (typeof session?.issuer !== 'string' || !session.issuer.trim() ||
        typeof session.subject !== 'string' || !session.subject.trim() ||
        typeof session.csrfHeader !== 'string' || !CSRF_HEADER.test(session.csrfHeader) || session.csrfHeader.trim() !== session.csrfHeader ||
        typeof session.csrfToken !== 'string' || !session.csrfToken || session.csrfToken.length > 4096 || INVALID_CSRF_TOKEN.test(session.csrfToken))
      throw new Error('The platform returned invalid sign-in metadata.');
    const identity = JSON.stringify([session.issuer, session.subject]);
    if (this.sessionChanged || (this.sessionIdentity !== undefined && this.sessionIdentity !== identity)) {
      this.sessionChanged = true;
      throw new PlatformScopeError(SESSION_CHANGED);
    }
    this.sessionIdentity = identity;
    return session;
  }

  private request(path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    return this.authenticatedRequest(this.modelUrl + path, body === undefined ? 'GET' : 'POST', body, signal);
  }

  private async authenticatedRequest(url: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown, signal?: AbortSignal): Promise<Response> {
    const session = this.sessionUrl && await this.session(this.sessionUrl, signal);
    const token = session ? null : await this.token();
    const response = await this.fetchPlatform(url, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(session && body !== undefined ? { [session.csrfHeader]: session.csrfToken } : {}),
      },
      ...(session ? { mode: 'same-origin', credentials: 'same-origin' } : { credentials: 'omit' }),
      signal,
    });
    // Account changes in another tab must not mix an in-flight read with the open account's draft.
    if (this.sessionUrl && body === undefined) await this.session(this.sessionUrl, signal);
    if (this.sessionChanged) throw new PlatformScopeError(SESSION_CHANGED);
    return response;
  }

  private async fetchPlatform(url: string, request: RequestInit): Promise<Response> {
    const response = await fetch(url, { ...request, redirect: 'error', cache: 'no-store' });
    if (!response.ok) {
      const error = await response.json().catch(() => undefined) as { code?: string; message?: string } | undefined;
      throw new PlatformError(response.status, error?.code ?? '', error?.message ?? `The platform returned HTTP ${response.status}.`,
        request.method === undefined || request.method === 'GET');
    }
    return response;
  }

  private async json<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await this.request(path, body, signal);
    return response.json() as Promise<T>;
  }

  private async reviews(branchId: string, signal: AbortSignal): Promise<readonly PlatformReviewSummary[] | undefined> {
    let list: { reviews: PlatformReviewSummary[] };
    try {
      list = await this.json(`/branches/${opaqueId(branchId)}/reviews`, undefined, signal);
    } catch (error) {
      if (!this.policyAdvertised && error instanceof PlatformError && error.status === 404) return undefined;
      throw error;
    }
    if (!Array.isArray(list?.reviews) || list.reviews.some(review => !review || typeof review.id !== 'string' ||
        !ID.test(review.id) || review.branchId !== branchId || typeof review.targetVersion !== 'string' ||
        !ID.test(review.targetVersion) || !REVIEW_STATES.includes(review.state) || typeof review.origin !== 'string' ||
        typeof review.authorId !== 'string' || (review.message !== undefined && typeof review.message !== 'string') ||
        (review.createdAt !== undefined && (typeof review.createdAt !== 'string' || !Number.isFinite(Date.parse(review.createdAt))))))
      throw new Error('The platform returned an invalid list of reviews for this branch.');
    return list.reviews;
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
    if (!manifest || manifest.id !== id || manifest.modelId !== this.config.modelId || typeof manifest.modelIri !== 'string' ||
      !SHA.test(manifest.sha256) || !manifest.assetBundle || !ID.test(manifest.assetBundle.id) ||
      !SHA.test(manifest.assetBundle.sha256) || !Array.isArray(manifest.graphs) ||
      !manifest.graphs.length || manifest.graphs.length > ROLES.length ||
      manifest.complete !== (manifest.graphs.length === ROLES.length) ||
      manifest.graphs.some(graph => !graph || !ROLES.includes(graph.role) || typeof graph.iri !== 'string' || !graph.iri) ||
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
    let scoped = false;
    try {
      const branch = await this.branch(model.branchId, signal);
      const base = Object.freeze({ id: version?.id ?? branch.headVersion });
      const manifest = await this.version(base.id, signal);
      scoped = !manifest.complete;
      if (manifest.modelIri !== model.iri) throw new Error('The RDF version belongs to a different model.');
      const modelGraph = manifest.graphs.find(graph => graph.role === 'model');
      if (scoped && !modelGraph)
        throw new PlatformScopeError('This graph scope does not include the model graph needed to open in Workspace.');
      const graphs = new Set(manifest.graphs.map(graph => graph.iri));
      const [trig, assetSource] = await Promise.all([
        this.versionRdf(manifest, signal),
        makePlatformAssetSource(manifest.assetBundle, { assetManifestUrl: this.assetManifestUrl, assetBase: this.assetBase, signal }),
      ]);
      const exact = indexedQuads(trig, graphs);
      if (scoped) {
        const identities = [...exact.values()].filter(quad =>
          quad.predicate.value === IRI.rdfType && quad.object.termType === 'NamedNode' && quad.object.value === IRI.Model);
        if (identities.length !== 1 || identities[0].subject.termType !== 'NamedNode' ||
            identities[0].subject.value !== manifest.modelIri || identities[0].graph.value !== modelGraph?.iri)
          throw new Error('The RDF model identity does not match the platform manifest.');
      }
      editor = await EditableModel.open(trig, `${this.config.modelId}.trig`, {
        assetSource, assetBase: this.assetBase, locale: this.locale,
        ...(scoped ? { readOnlyProjection: { modelIri: manifest.modelIri } } : {}),
      });
      if ((scoped ? editor.errors.length !== 0 : !editor.writable) || editor.iri !== manifest.modelIri)
        throw new Error(scoped ? 'The pinned assets could not open this model projection.' :
          'The pinned assets could not open this model for interoperable editing.');
      const current = editor;
      const normalized = scoped ? undefined : indexedQuads(current.serialize('trig'), graphs);
      const local = await openLocal(current);
      const ref = { iri: manifest.modelIri, branchId: branch.id };
      return {
        ...local, ref, base, get label() { return current.label; },
        readOnly: scoped || base.id !== branch.headVersion,
        platform: {
          branch, assetBundle: manifest.assetBundle,
          ...(scoped ? { visibleGraphRoles: Object.freeze(manifest.graphs.map(graph => graph.role)) } : {}),
          branches: () => this.branches(signal),
          reviews: async () => {
            if (scoped) throw new PlatformScopeError(SCOPED_READ_ONLY);
            return this.reviews(branch.id, signal);
          },
          ...(this.sessionUrl && this.config.access === undefined && !scoped ? {
            setReviewPolicy: async (current: WorkspaceReviewSettings, policy: ReviewPolicy) => {
              const response = await this.authenticatedRequest(`${this.tenantUrl}/workspaces/${opaqueId(current.workspaceId)}`, 'PATCH', {
                reviewPolicy: policy, expectedReviewPolicy: current.policy,
              }, signal);
              const workspace = await response.json();
              if (workspace?.id !== current.workspaceId || workspace.reviewPolicy !== policy)
                throw new Error('The platform returned different workspace review settings.');
            },
          } : {}),
          review: async id => {
            if (scoped) throw new Error(SCOPED_READ_ONLY);
            return this.loadReview(id, manifest, signal);
          },
          publish: async (review, mode) => {
            if (scoped) throw new Error(SCOPED_READ_ONLY);
            if (mode === 'direct' ? (!this.sessionUrl || !this.allows('propose')) : (this.sessionUrl && !this.allows('publish')))
              throw new Error('This host does not offer platform publication.');
            if (review.branchId !== branch.id || review.state !== 'ready' || !review.candidateSha256)
              throw new Error('Open the branch for this ready review before publishing it.');
            const published = await this.json<VersionManifest>(`/reviews/${opaqueId(review.id)}/publish`, {
              expectedHeadVersion: review.targetVersion, candidateSha256: review.candidateSha256, ...(mode ? { mode } : {}),
            }, signal);
            if (published.modelId !== manifest.modelId || published.sha256 !== review.candidateSha256)
              throw new Error('The publication response does not match the reviewed model and digest.');
            return { id: opaqueId(published.id) };
          },
          previewMerge: async source => {
            if (scoped) throw new Error(SCOPED_READ_ONLY);
            if (this.sessionUrl && !this.allows('propose'))
              throw new Error('This host does not offer platform proposals.');
            const review = await this.json<PlatformReview>(`/branches/${branch.id}/merges`, {
              sourceBranchId: source.id, sourceVersion: source.headVersion, expectedHeadVersion: base.id,
            }, signal);
            return this.loadReview(review.id, manifest, signal);
          },
          resolveMerge: async (review, choices) => {
            if (scoped) throw new Error(SCOPED_READ_ONLY);
            if (!this.allows('propose')) throw new Error('This host does not offer platform proposals.');
            const resolution = reviewResolution(review);
            if (signal.aborted || current.dirty || !resolution || review.modelId !== manifest.modelId ||
                review.branchId !== branch.id || review.targetVersion !== base.id || base.id !== branch.headVersion) {
              throw new Error('Open the current target branch with a clean draft before resolving the merge.');
            }
            const selected = new Map(choices.map(choice => [choice.id, choice.side]));
            if (choices.length !== resolution.groups.length || selected.size !== choices.length ||
                resolution.groups.some(group => !['target', 'source'].some(side => side === selected.get(group.id)))) {
              throw new Error('Choose a side for every merge conflict group.');
            }
            const staged = await this.json<PlatformReview>(`/reviews/${opaqueId(review.id)}/resolve`, {
              expectedHeadVersion: review.targetVersion,
              expectedSourceHeadVersion: resolution.sourceHeadVersion,
              choices: resolution.groups.map(({ id }) => ({ id, side: selected.get(id) })),
            }, signal);
            const stagedId = opaqueId(staged?.id);
            if (stagedId === review.id) throw new Error('The platform did not return a separate merge resolution.');
            const inspected = await this.loadReview(stagedId, manifest, signal);
            if (inspected.review.resolvedFrom !== review.id || inspected.review.branchId !== review.branchId ||
                inspected.review.targetVersion !== review.targetVersion || inspected.review.sourceVersion !== review.sourceVersion ||
                inspected.review.state === 'conflicted') {
              throw new Error('The merge resolution does not match the reviewed branches and versions.');
            }
            return inspected;
          },
        },
        submit: async change => {
          if (!normalized) return { status: 'refused', reason: SCOPED_READ_ONLY };
          if (signal.aborted || !this.allows('propose') || base.id !== branch.headVersion ||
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
      // The confirmed scope has narrowed even when its replacement snapshot fails verification.
      if (scoped && !isPlatformAccessLost(failure)) {
        throw new PlatformScopeError(failure instanceof Error ? failure.message : String(failure), { cause: failure });
      }
      throw failure;
    }
  }

  private async loadReview(id: string, opened: VersionManifest, signal: AbortSignal) {
    const path = `/reviews/${opaqueId(id)}`;
    const review = await this.json<PlatformReview>(path, undefined, signal);
    if (review.id !== id || review.modelId !== opened.modelId ||
        !['ready', 'blocked', 'conflicted'].includes(review.state))
      throw new Error('The review does not belong to this model.');
    reviewResolution(review);
    if (review.state !== 'ready') return { review };
    const target = await this.version(review.targetVersion, signal);
    if (!target.complete) throw new PlatformScopeError(SCOPED_READ_ONLY);
    if (target.modelIri !== opened.modelIri) throw new Error('The review target belongs to a different RDF model.');
    if (target.assetBundle.id !== opened.assetBundle.id || target.assetBundle.sha256 !== opened.assetBundle.sha256)
      throw new Error('Open the pinned metamodel bundle for the review before inspecting it.');
    const [before, after] = await Promise.all([
      this.versionRdf(target, signal),
      this.request(path + '/rdf', undefined, signal).then(response => verifiedRdf(response, review.candidateSha256 ?? '')),
    ]);
    const graphs = new Set(target.graphs.map(graph => graph.iri));
    const left = indexedQuads(before, graphs);
    const right = indexedQuads(after, graphs);
    return {
      review, added: difference(right, left), removed: difference(left, right),
      snapshots: { before: [...left.values()], after: [...right.values()] },
    };
  }
}
