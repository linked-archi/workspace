import type { Quad } from '@rdfjs/types';
import { parseModelText } from '@linked.archi/kernel/import-export/model-io.js';
import { IRI, triple } from '@linked.archi/kernel/model-manager/vocabulary.js';
import { quadKey } from '@linked.archi/kernel/rdf-engine/observable-store.js';
import { EditableModel } from '../model/editor-session';
import type { PlatformSourceConfig } from '../config';
import { digest, openLocal } from './local-source';
import { INVITATION_ID, readMemberDirectory, graphRoles, type MemberDirectory, type WorkspaceMembers } from './workspace-members';
import {
  SERVICE_PRINCIPAL_ID, keyLifetimes, readIssuedKey, readServicePrincipalDirectory,
  type KeyIssue, type ServicePrincipalDirectory, type WorkspaceServicePrincipals,
} from './workspace-service-principals';
import {
  SET_FILE_NAME, readPublishedSet, readPublishedSetList, readSetCheck, type MetamodelSetAccess, type MetamodelSets, type PublishedSet,
} from './metamodel-sets';
import { makePlatformAssetSource, readPinnedDocuments, type PinnedBundleReader } from './platform-assets';
import { readGitStatus } from './platform-git';
import { AUTHOR_NAME_LENGTH, PERSON_NAME_LENGTH, isShownName, readAccount, type OwnAccount } from './account';
import { readVersionHistory } from './version-history';
import {
  readWorkspaceModel, readWorkspaceModelList, readWorkspaceModels, readWorkspaceNames, type WorkspaceModelRegister,
} from './workspace-models';
import {
  readSharedReportList, sameReportDefinition, SHARED_REPORT_ID, type SharedReportAccess, type SharedReportList, type SharedReports,
} from './shared-reports';
import { canonicalJson } from './canonical-json';
import { readModelSearch, readModelSearchList, SEARCH_ID, type ModelSearches, type SearchAccess } from './model-searches';
import {
  MODEL_SOURCE_INTERFACE_VERSION,
  type DraftScope, type HistoryPage, type ModelRef, type ModelSource, type ModelSummary, type OpenModel, type PlatformBranch, type PlatformGit,
  type PlatformGraphRole,
  type PlatformReview, type PlatformReviewSummary, type ReviewPolicy, type WorkspaceReviewSettings, type SourceCapabilities, type VersionRef,
  type SourceIdentity, type WorkspaceModels,
} from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const SHA = /^[a-f0-9]{64}$/;
const INVITATION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const ROLES = graphRoles;
const TRIG = 'application/trig';
const CSRF_HEADER = /^x-[a-z0-9-]+$/i;
const INVALID_CSRF_TOKEN = /[^\x21-\x7e]/;
// The id of an account's or a program's changes: `oidc-` or `svc-` and a digest (PD-23).
const ACTOR_ID = /^(oidc|svc)-[a-f0-9]{64}$/;
// The longest address that the platform accepts.
const MAX_EMAIL = 254;
const MAX_WORKSPACE_NAME = 120;
const SESSION_CHANGED = 'The platform sign-in changed. Reopen the workspace for the current account.';
const SCOPED_READ_ONLY = 'This graph scope is read-only in Workspace.';
const MAX_RESOLUTION_GROUPS = 128;
// The platform's name for the asset set every installation ships: the pin of a model that has adopted no set.
const BUNDLED_SET = 'la-gram-bundled';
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
  /** The id that the account's own reviews carry as `authorId`. A platform that predates it sends none. */
  readonly actorId?: string;
  /** The address that the identity provider verified for the account. Absent when it verified none. */
  readonly email?: string;
  /** The name that other members see for the account (PD-31). Absent when the account has none, and on an earlier platform. */
  readonly name?: string;
  readonly csrfHeader: string;
  readonly csrfToken: string;
}

class PlatformError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly read: boolean,
    /** What the platform found in a model that it refused, as it sent it. */
    readonly findings?: unknown,
    /** The search as it is now, as the platform sent it with a change that it refused for an earlier revision (PD-32). */
    readonly search?: unknown) { super(message); }
}

export class PlatformScopeError extends Error {}

export function isPlatformAccessLost(failure: unknown): boolean {
  return failure instanceof PlatformScopeError ||
    (failure instanceof PlatformError && failure.read && [401, 403, 404].includes(failure.status));
}

/** An invitation link opens the platform's own page beside its API: …/api/v1/ → …/invitations/ (Req 14.4). */
export function invitationLinkBase(apiBase: URL): string | undefined {
  return apiBase.pathname.endsWith('/api/v1/') ? new URL('../../invitations/', apiBase).href : undefined;
}

function opaqueId(id: string): string {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('The platform identifier is invalid.');
  return id;
}

/** Checks that a value is text to show: a string that is not blank and has at most `max` characters. */
function shownText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= max;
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

async function sha256Hex(bytes: BufferSource): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function verifiedRdf(response: Response, sha256: string): Promise<string> {
  if (!SHA.test(sha256) || response.headers.get('Content-Type')?.split(';')[0] !== TRIG)
    throw new Error('The platform did not return a checksummed TriG document.');
  const bytes = await response.arrayBuffer();
  if (await sha256Hex(bytes) !== sha256)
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

/**
 * Returns the statements that a draft removes from the stored version and adds to it. Returns `undefined` if the
 * stored version has older forms of statements that the draft removes.
 *
 * Opening a model can change it before the draft begins: the kernel adds statements that the model lacks, and writes
 * retired terms in their present form. Those changes are not the draft's, so `opened`, the model as it opened, is what
 * the draft is compared with, and a change that opening made is not sent.
 */
function draftChanges(stored: ReadonlyMap<string, Quad>, opened: ReadonlyMap<string, Quad>, draft: ReadonlyMap<string, Quad>):
  { readonly removed: Quad[]; readonly added: Quad[] } | undefined {
  const dropped = difference(opened, draft);
  // The platform refuses to remove a statement that its version does not have. If opening only added such a statement,
  // there is nothing to remove. If opening wrote it in place of an older form, the older form would stay behind.
  const removed = dropped.filter(quad => stored.has(quadKey(quad)));
  if (removed.length < dropped.length && difference(stored, opened).length > 0) return undefined;
  const added = difference(draft, opened).filter(quad => !stored.has(quadKey(quad)));
  // A relationship stands for a direct statement, such as `billing accesses customers`, and the model has that
  // statement while a relationship stands for it. Opening adds one that the stored version lost, so a relationship
  // that the draft draws there finds it already in place. The stored version still needs it.
  const reified = new Set(added.flatMap(({ object }) => object.termType === 'Quad' ? [quadKey(object)] : []));
  for (const [key, quad] of opened) {
    if (!stored.has(key) && draft.has(key) && reified.has(quadKey(triple(quad.subject, quad.predicate, quad.object))))
      added.push(quad);
  }
  return { removed, added };
}

/** W05 uses the same workspace editor for each qualified backend. Storage identity stays in the source. */
export class PlatformModelSource implements ModelSource {
  readonly interfaceVersion = MODEL_SOURCE_INTERFACE_VERSION;
  readonly sourceId?: string;
  /**
   * Present with the platform's own sign-in, whose account decides which models are listed (Req 2.7). A host's `access`
   * setting limits what the account does with a model, so the list is offered with it too.
   */
  readonly modelChoices?: () => Promise<readonly WorkspaceModels[]>;
  /**
   * Present with the platform's own sign-in, which says whose name and settings these are (Req 4.7, PD-31). They are
   * the account's own and not the model's, so a host's `access` setting does not take them away.
   */
  readonly account?: OwnAccount;
  private readonly modelUrl: string;
  private readonly tenantUrl: string;
  private policyAdvertised = false;
  /** The model's workspace, from the latest editing access. An earlier platform does not name it. */
  private workspace?: string;
  private memberWorkspace?: string;
  private servicePrincipalWorkspace?: string;
  private gitAccess?: { readonly deliver: boolean; readonly submit: boolean };
  private reportAccess?: SharedReportAccess;
  private searchAccess?: SearchAccess;
  private setAccess?: MetamodelSetAccess;
  private setWorkspace?: string;
  private readonly assetManifestUrl: string;
  private readonly assetBase: string;
  private readonly earlierAssets: readonly string[];
  private readonly sessionUrl?: string;
  private readonly invitationBase?: string;
  private sessionIdentity?: string;
  private sessionChanged = false;
  /** The signed-in account, from the session's latest answer. */
  private identity?: SourceIdentity;

  constructor(private readonly config: PlatformSourceConfig,
    private readonly token: () => Promise<string | null>, private readonly locale?: string) {
    const apiBase = appUrl(config.url, true);
    this.tenantUrl = new URL(`tenants/${opaqueId(config.tenantId)}`, apiBase).href;
    this.modelUrl = `${this.tenantUrl}/models/${opaqueId(config.modelId)}`;
    this.assetManifestUrl = appUrl(config.assetManifestUrl).href;
    this.assetBase = appUrl(config.assetBase, true).href;
    const earlier: unknown = config.earlierAssetDigests ?? [];
    if (!Array.isArray(earlier) || earlier.length > 64 || !earlier.every(digest => typeof digest === 'string' && SHA.test(digest)))
      throw new Error('The earlier asset digests must be SHA-256 digests.');
    this.earlierAssets = [...earlier];
    if (config.authentication === 'session') {
      this.sessionUrl = new URL('session', apiBase).href;
      this.invitationBase = invitationLinkBase(apiBase);
      this.modelChoices = () => this.readModelChoices();
      this.account = this.ownAccount();
    } else if (config.authentication === 'bearer' || config.authentication === undefined) {
      this.sourceId = config.sourceId && JSON.stringify([this.modelUrl, config.sourceId]);
    } else {
      throw new Error('Use bearer or session authentication for the platform API.');
    }
  }

  /**
   * The session names the account in each answer, by an id that the platform makes for it. A bearer host has no session
   * here, and names its drafts by `sourceId`.
   */
  draftScope(): DraftScope | undefined {
    const account = this.sessionUrl && this.identity?.actorId;
    return account ? { service: this.tenantUrl, account, model: this.modelUrl } : undefined;
  }

  async capabilities(): Promise<SourceCapabilities> {
    let propose = this.allows('propose');
    let publish = this.allows('publish');
    let administer = false;
    let history = false;
    let reviewSettings: WorkspaceReviewSettings | undefined;
    if (this.sessionUrl) {
      const access = await this.json<{ propose: boolean; publish: boolean; reviewPolicy?: ReviewPolicy;
        workspaceId?: string; manageReviewPolicy?: boolean; manageMembers?: boolean; manageServicePrincipals?: boolean;
        directSave?: boolean; history?: boolean;
        git?: { deliver: boolean; submit: boolean }; reportDefinitions?: { add: boolean; manage: boolean };
        searches?: { add: boolean; share: boolean; manage: boolean };
        assetBundles?: { publish: boolean; adopt?: boolean } }>('/editing-access');
      const shared = access?.reportDefinitions;
      const kept = access?.searches;
      const sets = access?.assetBundles;
      if (typeof access?.propose !== 'boolean' || typeof access.publish !== 'boolean' ||
          (access.history !== undefined && typeof access.history !== 'boolean') || (access.git !== undefined &&
          (typeof access.git?.deliver !== 'boolean' || typeof access.git.submit !== 'boolean')) ||
          (shared !== undefined && (typeof shared?.add !== 'boolean' || typeof shared.manage !== 'boolean')) ||
          (kept !== undefined && (typeof kept?.add !== 'boolean' || typeof kept.share !== 'boolean' || typeof kept.manage !== 'boolean')) ||
          (sets !== undefined && (typeof sets?.publish !== 'boolean' || typeof access.workspaceId !== 'string' ||
            (sets.adopt !== undefined && typeof sets.adopt !== 'boolean'))))
        throw new Error('The platform returned invalid editing access.');
      this.workspace = access.workspaceId;
      // The sets are the workspace's: the platform names them where it keeps them. A host that limits this
      // element to proposing or publishing offers none, as it offers no members.
      this.setAccess = sets && this.config.access === undefined
        ? { publish: sets.publish, adopt: sets.adopt === true } : undefined;
      this.setWorkspace = this.setAccess ? opaqueId(access.workspaceId ?? '') : undefined;
      // The platform names the list for an account that reads the whole model. A host that limits this
      // element to proposing or publishing offers no shared reports, as it offers no members and no Git.
      this.reportAccess = shared && this.config.access === undefined ? { add: shared.add, manage: shared.manage } : undefined;
      // As for the shared reports: the platform names the searches for an account that reads the whole model, and a
      // host that limits this element offers none. An earlier platform says nothing of them (PD-32).
      this.searchAccess = kept && this.config.access === undefined
        ? { add: kept.add, share: kept.share, manage: kept.manage } : undefined;
      // A host that limits this element to proposing or publishing offers no Git controls.
      this.gitAccess = access.git && this.config.access === undefined && (access.git.deliver || access.git.submit)
        ? { deliver: access.git.deliver, submit: access.git.submit } : undefined;
      propose = propose && access.propose;
      publish = publish && access.publish;
      // History is for every account that reads the model, so a host that limits this element to proposing or
      // publishing still offers it (PD-24).
      history = access.history === true;
      this.memberWorkspace = access.manageMembers === true && this.config.access === undefined
        ? opaqueId(access.workspaceId ?? '') : undefined;
      // As for members: a platform without service principals says nothing, and a host limit offers none (WD-84).
      this.servicePrincipalWorkspace = access.manageServicePrincipals === true && this.config.access === undefined
        ? opaqueId(access.workspaceId ?? '') : undefined;
      if (access.reviewPolicy !== undefined) {
        if (!POLICIES.includes(access.reviewPolicy) || typeof access.workspaceId !== 'string' ||
            typeof access.directSave !== 'boolean' || typeof access.manageReviewPolicy !== 'boolean')
          throw new Error('The platform returned invalid workspace review settings.');
        this.policyAdvertised = true;
        administer = this.config.access === undefined && access.manageReviewPolicy;
        reviewSettings = { workspaceId: opaqueId(access.workspaceId), policy: access.reviewPolicy, manage: administer,
          directSave: propose && access.directSave && access.reviewPolicy === 'optional' };
      }
    }
    return {
      write: propose ? 'propose' : 'none', publish,
      administer: administer || !!this.memberWorkspace || !!this.servicePrincipalWorkspace,
      ...(this.memberWorkspace ? { manageMembers: true } : {}),
      ...(this.servicePrincipalWorkspace ? { manageServicePrincipals: true } : {}), ...(reviewSettings ? { reviewSettings } : {}),
      ...(this.reportAccess ? { sharedReports: this.reportAccess } : {}),
      ...(this.searchAccess ? { searches: this.searchAccess } : {}),
      ...(this.setAccess ? { metamodelSets: this.setAccess } : {}), history, comments: false, todos: false, resources: false,
      serverQuery: false, live: false,
      ...(this.sessionUrl && this.identity ? { identity: this.identity } : {}),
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
        typeof session.csrfToken !== 'string' || !session.csrfToken || session.csrfToken.length > 4096 || INVALID_CSRF_TOKEN.test(session.csrfToken) ||
        (session.actorId !== undefined && (typeof session.actorId !== 'string' || !ACTOR_ID.test(session.actorId))) ||
        (session.email !== undefined && !shownText(session.email, MAX_EMAIL)) ||
        (session.name !== undefined && !isShownName(session.name, PERSON_NAME_LENGTH)))
      throw new Error('The platform returned invalid sign-in metadata.');
    const identity = JSON.stringify([session.issuer, session.subject]);
    if (this.sessionChanged || (this.sessionIdentity !== undefined && this.sessionIdentity !== identity)) {
      this.sessionChanged = true;
      throw new PlatformScopeError(SESSION_CHANGED);
    }
    this.sessionIdentity = identity;
    // Review and Home find the account's own reviews by its id, and the top bar shows its name and its address
    // (Req 4.7, 5.2). The address is apart from the name, because Home finds the account's subscriptions by it (WD-89).
    this.identity = session.actorId ? {
      actorId: session.actorId,
      ...(session.name ? { name: session.name } : {}),
      ...(session.email ? { address: session.email } : {}),
    } : undefined;
    return session;
  }

  private request(path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    return this.authenticatedRequest(this.modelUrl + path, body === undefined ? 'GET' : 'POST', body, signal);
  }

  private async authenticatedRequest(url: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown,
    signal?: AbortSignal, revision?: string): Promise<Response> {
    const session = this.sessionUrl && await this.session(this.sessionUrl, signal);
    const token = session ? null : await this.token();
    const response = await this.fetchPlatform(url, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(revision ? { 'If-Match': `"${revision}"` } : {}),
        ...(session && method !== 'GET' ? { [session.csrfHeader]: session.csrfToken } : {}),
      },
      ...(session ? { mode: 'same-origin', credentials: 'same-origin' } : { credentials: 'omit' }),
      signal,
    });
    // Account changes in another tab must not mix an in-flight read with the open account's draft.
    if (this.sessionUrl && method === 'GET') await this.session(this.sessionUrl, signal);
    if (this.sessionChanged) throw new PlatformScopeError(SESSION_CHANGED);
    return response;
  }

  private async fetchPlatform(url: string, request: RequestInit): Promise<Response> {
    const response = await fetch(url, { ...request, redirect: 'error', cache: 'no-store' });
    if (!response.ok) {
      const error = await response.json().catch(() => undefined) as
        { code?: string; message?: string; findings?: unknown; search?: unknown } | undefined;
      throw new PlatformError(response.status, error?.code ?? '', error?.message ?? `The platform returned HTTP ${response.status}.`,
        request.method === undefined || request.method === 'GET', error?.findings, error?.search);
    }
    return response;
  }

  /**
   * Reads the account's workspaces and the models that it can read in each (Req 2.7, PD-27). A workspace without such a
   * model is left out.
   */
  private async readModelChoices(): Promise<readonly WorkspaceModels[]> {
    const url = `${this.tenantUrl}/workspaces`;
    const read = async (target: string): Promise<unknown> => (await this.authenticatedRequest(target, 'GET')).json();
    const lists = await Promise.all(readWorkspaceNames(await read(url)).map(async ({ id, name }) => ({
      id, name,
      models: readWorkspaceModels(await read(`${url}/${id}/models`), id, this.locale)
        .map(model => model.id === this.config.modelId ? { ...model, current: true } : model),
    })));
    return lists.filter(workspace => workspace.models.length > 0);
  }

  /**
   * The signed-in account's own name and settings in the tenant (Req 4.7, PD-31). The platform answers for the account
   * of the session, so a request names no account.
   */
  private ownAccount(): OwnAccount {
    const url = `${this.tenantUrl}/account`;
    return {
      read: async () => readAccount(await (await this.authenticatedRequest(url, 'GET')).json()),
      // Async, so that a refused argument rejects like a refused request.
      change: async (revision, change) => {
        if (!SHA.test(revision)) throw new Error('Invalid revision of the account settings.');
        return readAccount(await (await this.authenticatedRequest(url, 'PATCH', change, undefined, revision)).json());
      },
    };
  }

  /** Reads the name of the workspace that the latest editing access names (Req 14.9). */
  private async workspaceName(signal: AbortSignal): Promise<string> {
    const id = opaqueId(this.workspace ?? '');
    const response = await this.authenticatedRequest(`${this.tenantUrl}/workspaces/${id}`, 'GET', undefined, signal);
    const workspace = await response.json() as { id?: unknown; name?: unknown } | null;
    if (workspace?.id !== id || !shownText(workspace.name, MAX_WORKSPACE_NAME))
      throw new Error('The platform returned a different workspace.');
    return workspace.name;
  }

  /**
   * The workspace comes from the latest editing access, not from the one read when the model opened: an
   * account given administration while its model is open manages members after its access is next read,
   * and one that lost it is refused before any request (Req 14.4, WD-69).
   */
  private members(signal: AbortSignal): WorkspaceMembers {
    const url = (...path: string[]) => {
      if (!this.memberWorkspace) throw new Error('This account does not manage the members of this workspace.');
      return [`${this.tenantUrl}/workspaces/${opaqueId(this.memberWorkspace)}/members`, ...path].join('/');
    };
    const send = async (method: 'POST' | 'PUT' | 'DELETE', revision: string, target: string, body?: unknown) => {
      if (!SHA.test(revision)) throw new Error('Invalid member list revision.');
      return (await this.authenticatedRequest(target, method, body, signal, revision)).json();
    };
    const mutate = async (method: 'POST' | 'PUT' | 'DELETE', revision: string, target: string, body?: unknown) =>
      readMemberDirectory(await send(method, revision, target, body));
    return {
      list: async () => readMemberDirectory(await (await this.authenticatedRequest(url(), 'GET', undefined, signal)).json()),
      // Async throughout, so that a refused argument rejects like a refused request.
      add: async (revision, subject, settings) => mutate('POST', revision, url(), { subject, ...settings }),
      update: async (revision, id, settings) => mutate('PUT', revision, url(opaqueId(id)), settings),
      remove: async (revision, id) => mutate('DELETE', revision, url(opaqueId(id))),
      invite: async (revision, email, settings) => {
        if (!this.invitationBase) throw new Error('Invitation links need the platform API at a URL ending in /api/v1/.');
        const { created, ...listed } = await send('POST', revision, url('invitations'), { email, ...settings }) as
          MemberDirectory & { created?: { id?: unknown; token?: unknown; expiresAt?: unknown } };
        const directory = readMemberDirectory(listed);
        const invited = directory.invitations?.find(item => item.id === created?.id);
        // The link is shown once: it must be the one the platform keeps a digest of, for the invitation it lists.
        if (typeof created?.token !== 'string' || !INVITATION_TOKEN.test(created.token) || !invited ||
            created.expiresAt !== invited.expiresAt || invited.email.toLowerCase() !== email.toLowerCase())
          throw new Error('The platform returned an invalid invitation.');
        return { directory, invitation: { id: invited.id, email: invited.email, expiresAt: invited.expiresAt,
          link: new URL(created.token, this.invitationBase).href } };
      },
      revokeInvitation: async (revision, id) => {
        if (!INVITATION_ID.test(id)) throw new Error('The platform identifier is invalid.');
        return mutate('DELETE', revision, url('invitations', id));
      },
    };
  }

  /**
   * The models of the workspace that the latest editing access names, for a member who manages its members (Req 14.10,
   * WD-93). The platform decides each request, and its list says what the account can do.
   */
  private modelRegister(signal: AbortSignal): WorkspaceModelRegister {
    const workspace = () => {
      if (!this.memberWorkspace) throw new Error('This account does not administer this workspace.');
      return opaqueId(this.memberWorkspace);
    };
    const url = () => `${this.tenantUrl}/workspaces/${workspace()}/models`;
    return {
      list: async () =>
        readWorkspaceModelList(await (await this.authenticatedRequest(url(), 'GET', undefined, signal)).json(), workspace(), this.locale),
      assets: set => makePlatformAssetSource(set && { id: set.id, sha256: set.sha256 }, {
        assetManifestUrl: this.assetManifestUrl, assetBase: this.assetBase, signal,
        ...(set ? { extension: this.publishedBundle(set.id, signal) } : {}),
      }),
      add: async ({ id, rdf, access, set }) => {
        const response = await this.authenticatedRequest(url(), 'POST', {
          id: opaqueId(id), rdf, access, ...(set ? { assetBundle: { id: set.id, sha256: set.sha256 } } : {}),
        }, signal);
        const model = readWorkspaceModel(await response.json(), workspace(), this.locale);
        if (model.id !== id) throw new Error('The platform returned a different model.');
        return { model, created: response.status === 201 };
      },
      // Async, so that a refused identifier rejects like a refused request.
      enableEditing: async id => {
        const response = await this.authenticatedRequest(`${url()}/${opaqueId(id)}`, 'PATCH', { editingEnabled: true }, signal);
        const answer = await response.json() as { id?: unknown; editingEnabled?: unknown } | null;
        if (answer?.id !== id || answer.editingEnabled !== true) throw new Error('The platform returned an invalid model.');
      },
      remove: async id => { await this.authenticatedRequest(`${url()}/${opaqueId(id)}`, 'DELETE', undefined, signal); },
    };
  }

  /**
   * The workspace's service principals and their keys (Req 14.8, WD-84), named from the latest editing access as the
   * members are (WD-69). A key is in the answer that issues it and nowhere else: it is checked against the list it
   * comes with and handed to the caller, never kept here (Req 16.2).
   */
  private servicePrincipals(signal: AbortSignal): WorkspaceServicePrincipals {
    const url = (...path: string[]) => {
      if (!this.servicePrincipalWorkspace) throw new Error('This account does not manage the service principals of this workspace.');
      return [`${this.tenantUrl}/workspaces/${opaqueId(this.servicePrincipalWorkspace)}/service-principals`, ...path].join('/');
    };
    const id = (value: string) => {
      if (!SERVICE_PRINCIPAL_ID.test(value)) throw new Error('The platform identifier is invalid.');
      return value;
    };
    const lifetime = (days: number) => {
      if (!(keyLifetimes as readonly number[]).includes(days)) throw new Error('A key lasts 30, 90 or 365 days.');
      return days;
    };
    const send = async (method: 'POST' | 'PUT' | 'DELETE', revision: string, target: string, body?: unknown) => {
      if (!SHA.test(revision)) throw new Error('Invalid service principal list revision.');
      return (await this.authenticatedRequest(target, method, body, signal, revision)).json();
    };
    const mutate = async (method: 'PUT' | 'DELETE', revision: string, target: string, body?: unknown) =>
      readServicePrincipalDirectory(await send(method, revision, target, body));
    const issue = async (revision: string, target: string, body: unknown, servicePrincipalId?: string): Promise<KeyIssue> => {
      const { created, ...listed } = await send('POST', revision, target, body) as ServicePrincipalDirectory &
        { created?: { servicePrincipalId?: unknown; keyId?: unknown; key?: unknown; expiresAt?: unknown } };
      const directory = readServicePrincipalDirectory(listed);
      return { directory, key: readIssuedKey(directory, servicePrincipalId, created) };
    };
    return {
      list: async () => readServicePrincipalDirectory(await (await this.authenticatedRequest(url(), 'GET', undefined, signal)).json()),
      // Async throughout, so that a refused argument rejects like a refused request.
      create: async (revision, settings, lifetimeDays) => {
        const issued = await issue(revision, url(), { ...settings, keyLifetimeDays: lifetime(lifetimeDays) });
        // The key is shown under the name asked for: it must belong to the service principal just made.
        if (issued.directory.servicePrincipals.find(item => item.id === issued.key.servicePrincipalId)?.name !== settings.name)
          throw new Error('The platform returned an invalid key.');
        return issued;
      },
      update: async (revision, principal, settings) => mutate('PUT', revision, url(id(principal)), settings),
      remove: async (revision, principal) => mutate('DELETE', revision, url(id(principal))),
      issueKey: async (revision, principal, lifetimeDays) =>
        issue(revision, url(id(principal), 'keys'), { lifetimeDays: lifetime(lifetimeDays) }, principal),
      revokeKey: async (revision, principal, key) => mutate('DELETE', revision, url(id(principal), 'keys', id(key))),
    };
  }

  /**
   * The model's shared report definitions (Req 12.15, WD-72). The platform decides each request by the role
   * the account has then; the editing access only says what to offer.
   */
  private sharedReports(signal: AbortSignal): SharedReports {
    const url = `${this.modelUrl}/report-definitions`;
    const send = async (method: 'POST' | 'DELETE', revision: string, target: string, body?: unknown) => {
      if (!SHA.test(revision)) throw new Error('Invalid shared report list revision.');
      return (await this.authenticatedRequest(target, method, body, signal, revision)).json();
    };
    return {
      list: async () => readSharedReportList(await (await this.authenticatedRequest(url, 'GET', undefined, signal)).json()),
      add: async (revision, report) => {
        const { created, ...listed } = await send('POST', revision, url, report) as SharedReportList & { created?: unknown };
        const list = readSharedReportList(listed);
        const shared = list.reports.find(item => item.id === created);
        // What members open is what was shared: the same name, asset set and settings, by this account.
        if (!shared?.own || shared.name !== report.name || shared.assets !== report.assets ||
            !sameReportDefinition(shared.definition, report.definition))
          throw new Error('The platform returned a different shared report definition.');
        return { list, created: shared };
      },
      remove: async (revision, id) => {
        if (!SHARED_REPORT_ID.test(id)) throw new Error('The platform identifier is invalid.');
        return readSharedReportList(await send('DELETE', revision, `${url}/${id}`));
      },
    };
  }

  /**
   * The searches of the model (Req 6.7, PD-32). The platform decides each request by the role that the account has
   * then. The editing access only says what to offer.
   */
  private searches(signal: AbortSignal): ModelSearches {
    const url = `${this.modelUrl}/searches`;
    const one = (id: string) => {
      if (!SEARCH_ID.test(id)) throw new Error('The platform identifier is invalid.');
      return `${url}/${id}`;
    };
    const revised = (revision: string) => {
      if (!SHA.test(revision)) throw new Error('Invalid revision of the search.');
      return revision;
    };
    return {
      list: async () => readModelSearchList(await (await this.authenticatedRequest(url, 'GET', undefined, signal)).json()),
      add: async search => {
        const created = readModelSearch(await (await this.authenticatedRequest(url, 'POST', search, signal)).json());
        // What the account keeps is what it sent: the same name, description, definition and sharing, as its own.
        if (!created.own || created.name !== search.name || created.description !== search.description
            || created.shared !== (search.shared ?? false)
            || canonicalJson(created.definition) !== canonicalJson(search.definition))
          throw new Error('The platform returned a different search.');
        return created;
      },
      change: async (id, revision, change) => {
        const response = await this.authenticatedRequest(one(id), 'PATCH', change, signal, revised(revision));
        // The platform sends no search when the account no longer sees it, because it stopped the sharing of
        // another account's search.
        if (response.status === 204) return undefined;
        const changed = readModelSearch(await response.json());
        if (changed.id !== id) throw new Error('The platform returned a different search.');
        return changed;
      },
      remove: async (id, revision) => {
        await this.authenticatedRequest(one(id), 'DELETE', undefined, signal, revised(revision));
      },
      mark: async (id, mark, set) => {
        const target = `${one(id)}/${mark === 'favourite' ? 'favourite' : 'opens-first'}`;
        await this.authenticatedRequest(target, set ? 'PUT' : 'DELETE', undefined, signal);
      },
    };
  }

  /**
   * The metamodel sets of the model's workspace (Req 14.5, WD-75). The platform decides each request by the role
   * the account has then; the editing access only says what to offer.
   */
  private metamodelSets(signal: AbortSignal): MetamodelSets {
    const url = () => {
      if (!this.setWorkspace) throw new Error('This workspace lists no metamodel sets.');
      return `${this.tenantUrl}/workspaces/${opaqueId(this.setWorkspace)}/asset-bundles`;
    };
    return {
      list: async () => readPublishedSetList(await (await this.authenticatedRequest(url(), 'GET', undefined, signal)).json()),
      publish: async documents => {
        // The request says what the member confirmed on the screen: the documents are read by anyone at their addresses.
        const response = await this.authenticatedRequest(url(), 'POST', {
          public: true, documents: documents.map(({ iri, name, content }) => ({ iri, name, content })),
        }, signal);
        const set = readPublishedSet(await response.json());
        // The stored set is the one sent: the same documents, each with the bytes that were sent.
        const sent = new Map(await Promise.all(documents.map(async document =>
          [document.iri, await sha256Hex(new TextEncoder().encode(document.content))] as const)));
        if (set.documents.length !== sent.size || set.documents.some(document => sent.get(document.iri) !== document.sha256))
          throw new Error('The platform returned a different metamodel set.');
        return { set, created: response.status === 201 };
      },
      // The platform loads the set with its kernel: the request names the set and sends nothing else (Req 14.7).
      check: async id => {
        if (!SHA.test(id)) throw new Error('The metamodel set identifier is invalid.');
        return readSetCheck(await (await this.authenticatedRequest(`${url()}/${id}/check`, 'POST', undefined, signal)).json(), id);
      },
      // The set as the platform keeps it, read and checked as the set a model adopts is (WD-76): against its pin,
      // and against the documents the list gave for it. The index names each document `<set>/<file name>`.
      documents: async set => {
        if (!SHA.test(set.id) || !SHA.test(set.sha256)) throw new Error('The metamodel set identifier is invalid.');
        const stored = await readPinnedDocuments({ id: set.id, sha256: set.sha256 }, this.publishedBundle(set.id, signal));
        const listed = new Map(set.documents.map(document => [document.iri, document.sha256]));
        const documents = stored.map(({ iri, path, text }) => ({ iri, name: path.slice(path.lastIndexOf('/') + 1), content: text }));
        if (stored.length !== listed.size || stored.some(document => listed.get(document.iri) !== document.sha256)
            || documents.some(document => !SET_FILE_NAME.test(document.name)))
          throw new Error('The platform returned a different metamodel set.');
        return documents;
      },
    };
  }

  private git(access: { readonly deliver: boolean; readonly submit: boolean }, branch: PlatformBranch, base: VersionRef,
    manifest: VersionManifest, signal: AbortSignal): PlatformGit {
    const path = `/branches/${branch.id}/git`;
    const status = async () => readGitStatus(await this.json(path, undefined, signal), branch.id);
    const atHead = () => {
      if (base.id !== branch.headVersion) throw new Error('Open the current version of this branch first.');
    };
    return {
      canDeliver: access.deliver, canSubmit: access.submit, status,
      deliver: async () => {
        atHead();
        if (!access.deliver) throw new Error('This account cannot publish this branch to Git.');
        const receipt = await this.json<{ versionId?: string; gitCommit?: string }>(`${path}-publication`,
          { expectedHeadVersion: base.id }, signal);
        const delivered = await status();
        if (receipt?.versionId !== base.id || !delivered.delivered || delivered.publishedCommit !== receipt.gitCommit)
          throw new Error('The platform did not confirm this version on the Git publication branch.');
        return delivered;
      },
      submit: async shown => {
        atHead();
        if (!access.submit) throw new Error('This account cannot submit Git changes for this branch.');
        if (shown.branchId !== branch.id || shown.headVersion !== base.id || shown.workingState !== 'ahead' || !shown.workingCommit)
          throw new Error('Read the Git status of this branch again before submitting.');
        const review = await this.json<PlatformReview>(path, { expectedHeadVersion: base.id, gitCommit: shown.workingCommit }, signal);
        return this.loadReview(opaqueId(review?.id), manifest, signal);
      },
    };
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
        (review.authorName !== undefined && !isShownName(review.authorName, AUTHOR_NAME_LENGTH)) ||
        (review.createdAt !== undefined && (typeof review.createdAt !== 'string' || !Number.isFinite(Date.parse(review.createdAt))))))
      throw new Error('The platform returned an invalid list of reviews for this branch.');
    return list.reviews;
  }

  /**
   * Reads a page of an element's History on a branch: the versions that changed the element or a relationship with
   * an end at it, newest first, with the changes of each (Req 7.7, PD-24). The platform leaves out what the account
   * may not read.
   */
  private async history(branchId: string, element: string, before: string | undefined, signal: AbortSignal): Promise<HistoryPage> {
    if (typeof element !== 'string' || !element) throw new Error('Name the element by its IRI.');
    const query = new URLSearchParams({ element, ...(before === undefined ? {} : { before: opaqueId(before) }) });
    return readVersionHistory(await this.json(`/branches/${opaqueId(branchId)}/versions?${query}`, undefined, signal), element);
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

  /**
   * The metamodel bundle a version pins beside the bundled assets, as the platform stores it. Whoever reads
   * the version reads it; the asset source checks every byte against the version's pin (Req 2.3).
   */
  private pinnedBundle(versionId: string, signal: AbortSignal): PinnedBundleReader {
    const url = `${this.modelUrl}/versions/${opaqueId(versionId)}/asset-bundle`;
    const read = async (target: string) => (await this.authenticatedRequest(target, 'GET', undefined, signal)).arrayBuffer();
    return {
      index: () => read(url),
      document: async sha256 => {
        if (!SHA.test(sha256)) throw new Error('Invalid metamodel document digest.');
        return read(`${url}/documents/${sha256}`);
      },
    };
  }

  /**
   * A set the workspace published, as the platform keeps it, for a member who opens a model on it before any
   * version pins it (Req 14.6). The asset source checks every byte against the set's pin.
   */
  private publishedBundle(setId: string, signal: AbortSignal): PinnedBundleReader {
    const url = () => {
      if (!this.setWorkspace) throw new Error('This workspace lists no metamodel sets.');
      return `${this.tenantUrl}/workspaces/${opaqueId(this.setWorkspace)}/asset-bundles/${setId}`;
    };
    const read = async (target: string) => (await this.authenticatedRequest(target, 'GET', undefined, signal)).arrayBuffer();
    return {
      index: async () => read(url()),
      document: async sha256 => {
        if (!SHA.test(sha256)) throw new Error('Invalid metamodel document digest.');
        return read(`${url()}/documents/${sha256}`);
      },
    };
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
    return this.openVersion(model, version);
  }

  /**
   * With `adopted`, which is given for the head of a branch only, that version opens on the set of the
   * workspace in place of its own pin, and the draft starts with the set's metamodels declared. Its submission
   * names the set, and the platform decides (Req 14.6, WD-76). A version on a set opens on another revision of
   * it the same way, and declares nothing: a revision has the same metamodels, and the draft changes the pin
   * alone (PD-16).
   */
  private async openVersion(model: ModelRef, version?: VersionRef, adopted?: PublishedSet): Promise<OpenModel> {
    const lifetime = new AbortController();
    const signal = lifetime.signal;
    let editor: EditableModel | undefined;
    let scoped = false;
    let moving = false;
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
      if (adopted) {
        if (!this.sessionUrl || !this.setAccess?.adopt) throw new Error('This account cannot adopt a metamodel set for this model.');
        // Whether the set is a revision of the one the version is on is the platform's to decide.
        moving = manifest.assetBundle.id !== BUNDLED_SET;
        if (moving && (!SHA.test(manifest.assetBundle.id) || manifest.assetBundle.id === adopted.id))
          throw new Error('This model is on a metamodel set already.');
        if (scoped || !SHA.test(adopted.id) || !SHA.test(adopted.sha256) || !adopted.metamodels.length)
          throw new Error('A metamodel set is adopted on the complete current version of a branch.');
      }
      const [trig, assetSource] = await Promise.all([
        this.versionRdf(manifest, signal),
        makePlatformAssetSource(adopted ? { id: adopted.id, sha256: adopted.sha256 } : manifest.assetBundle, {
          assetManifestUrl: this.assetManifestUrl, assetBase: this.assetBase, signal, earlier: this.earlierAssets,
          // The hosted platform stores the bundles its versions pin, and the sets its workspaces published.
          // A bearer host serves the bundled set only.
          ...(adopted ? { extension: this.publishedBundle(adopted.id, signal) }
            : this.sessionUrl ? { extension: this.pinnedBundle(manifest.id, signal) } : {}),
        }),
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
      // The declaration is the draft's first change: what is sent is what differs from the version as it opened.
      if (adopted && !moving) await current.declareMetamodels(adopted.metamodels.map(metamodel => metamodel.iri));
      const adoption = adopted && Object.freeze({
        id: adopted.id, sha256: adopted.sha256, ...(moving ? { from: Object.freeze({ ...manifest.assetBundle }) } : {}),
      });
      const local = await openLocal(current);
      const ref = { iri: manifest.modelIri, branchId: branch.id };
      return {
        ...local, ref, base, get label() { return current.label; },
        readOnly: scoped || base.id !== branch.headVersion,
        platform: {
          branch, assetBundle: manifest.assetBundle,
          ...(adoption ? { adoption } : {}),
          // A model takes a set once, from the bundled assets, and moves between the revisions of that set, at the
          // head of a branch. The platform decides each time (PD-16).
          ...(this.sessionUrl && this.config.access === undefined && !scoped && !adoption && base.id === branch.headVersion
            ? manifest.assetBundle.id === BUNDLED_SET ? { adoptMetamodelSet: (set: PublishedSet) => this.openVersion(ref, undefined, set) }
              : SHA.test(manifest.assetBundle.id) ? { moveToRevision: (set: PublishedSet) => this.openVersion(ref, undefined, set) } : {}
            : {}),
          ...(this.sessionUrl && this.config.access === undefined ? { workspaceName: () => this.workspaceName(signal) } : {}),
          ...(this.sessionUrl && this.config.access === undefined ? { members: this.members(signal) } : {}),
          ...(this.sessionUrl && this.config.access === undefined ? { models: this.modelRegister(signal) } : {}),
          ...(this.sessionUrl && this.config.access === undefined ? { servicePrincipals: this.servicePrincipals(signal) } : {}),
          ...(this.sessionUrl && this.config.access === undefined && !scoped ? { sharedReports: this.sharedReports(signal) } : {}),
          ...(this.sessionUrl && this.config.access === undefined && !scoped ? { searches: this.searches(signal) } : {}),
          ...(this.sessionUrl && this.config.access === undefined ? { metamodelSets: this.metamodelSets(signal) } : {}),
          ...(scoped ? { visibleGraphRoles: Object.freeze(manifest.graphs.map(graph => graph.role)) } : {}),
          branches: () => this.branches(signal),
          ...(!scoped && this.allows('propose') ? {
            createBranch: async (name: string) => {
              const created = await this.json<PlatformBranch>('/branches', { name, fromVersion: base.id }, signal);
              if (!created || !ID.test(created.id) || created.name !== name || created.headVersion !== base.id ||
                  created.modelId !== this.config.modelId)
                throw new Error('The platform returned a different branch.');
              return created;
            },
          } : {}),
          ...(this.gitAccess && !scoped ? { git: this.git(this.gitAccess, branch, base, manifest, signal) } : {}),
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
          const changes = draftChanges(exact, normalized, indexedQuads(current.serialize('trig'), graphs));
          if (!changes)
            return { status: 'refused', reason: 'This edit depends on a local normalization absent from the source version.' };
          const { removed, added } = changes;
          // A move to another revision changes the pin, which the submission names: it may change nothing else.
          if (!removed.length && !added.length && !adoption?.from)
            return { status: 'refused', reason: 'The draft has no RDF changes to submit.' };
          const part = async (quads: Quad[]) => {
            const text = quads.length ? current.io.serializeQuads(quads, ref.iri, 'trig') : '';
            return { trig: text, sha256: await digest(text) };
          };
          const [removedPart, addedPart] = await Promise.all([part(removed), part(added)]);
          try {
            const review = await this.json<PlatformReview>(`/branches/${branch.id}/change-sets`, {
              baseVersion: base.id, removed: removedPart, added: addedPart, origin: 'workspace',
              ...(change.message ? { message: change.message } : {}),
              // The set this draft was opened on: the platform checks the candidate against it (Req 14.6). The
              // platform names a set by its identifier and pin alone; where the model moves from is its own record.
              ...(adoption ? { assetBundle: { id: adoption.id, sha256: adoption.sha256 } } : {}),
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
        // The editing access says whether the platform serves History, and the source reads it with the platform's
        // session only. So a host with bearer credentials offers no History (PD-24).
        ...(this.sessionUrl ? { history: (element: string, before?: string) => this.history(branch.id, element, before, signal) } : {}),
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
    if (review.authorName !== undefined && !isShownName(review.authorName, AUTHOR_NAME_LENGTH))
      throw new Error('The platform returned an invalid author name for this review.');
    if (review.assetBundle !== undefined && (!review.assetBundle || !SHA.test(review.assetBundle.id) ||
        !SHA.test(review.assetBundle.sha256)))
      throw new Error('The platform returned an invalid metamodel set for this review.');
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
