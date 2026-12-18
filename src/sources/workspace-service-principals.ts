import type { PlatformGraphRole } from './model-source';
import { accessLevel, graphRoles, type AccessLevel, type MemberModel, type ModelGrant } from './workspace-members';

/** Whether a service principal list was refused because it changed since the revision a change was prepared against. */
export function isServicePrincipalListStale(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status === 412;
}

/** A program reads and proposes; people review, publish and administer (Req 14.8, PD-23). */
export const servicePrincipalRoles = ['viewer', 'analyst', 'editor'] as const;
export type ServicePrincipalRole = typeof servicePrincipalRoles[number];

/** Every key expires, after the days chosen when it is issued (PD-23). */
export const keyLifetimes = [30, 90, 365] as const;
export type KeyLifetime = typeof keyLifetimes[number];
export const DEFAULT_KEY_LIFETIME: KeyLifetime = 90;

/** The keys a service principal has in force at once: the one in use and its replacement (PD-23). */
export const KEYS_IN_FORCE = 2;
export const SERVICE_PRINCIPAL_NAME_LENGTH = 120;

export interface ServicePrincipalSettings {
  readonly name: string;
  readonly role: ServicePrincipalRole;
  readonly grants: readonly ModelGrant[];
}

/** A key as the list shows it: its id and last four characters, never the key. */
export interface ServiceKey {
  readonly id: string;
  /** `lask_…` and the key's last four characters. */
  readonly hint: string;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly expiresAt: string;
  /** To the minute; absent until the key is first used. */
  readonly lastUsedAt?: string;
}

export interface ServicePrincipal extends ServicePrincipalSettings {
  readonly id: string;
  /** The author id its changes carry in reviews and versions. */
  readonly actorId: string;
  readonly createdAt: string;
  readonly createdBy: string;
  /** Its keys that are not revoked, the expired ones included, oldest first. */
  readonly keys: readonly ServiceKey[];
}

export interface ServicePrincipalDirectory {
  readonly revision: string;
  readonly models: readonly MemberModel[];
  readonly servicePrincipals: readonly ServicePrincipal[];
}

/** A key just issued. It exists here and in the program it is given to: the platform keeps a digest (Req 16.2). */
export interface IssuedKey {
  readonly servicePrincipalId: string;
  readonly keyId: string;
  readonly key: string;
  readonly expiresAt: string;
}

export interface KeyIssue {
  readonly directory: ServicePrincipalDirectory;
  readonly key: IssuedKey;
}

/**
 * A hosted workspace's service principals and their keys (Req 14.8). Each change names the revision of the list it
 * was prepared against and returns the list as it is afterwards. The platform refuses a change against an older
 * revision.
 */
export interface WorkspaceServicePrincipals {
  list(): Promise<ServicePrincipalDirectory>;
  /** Creates a service principal with its first key. */
  create(revision: string, settings: ServicePrincipalSettings, lifetimeDays: KeyLifetime): Promise<KeyIssue>;
  update(revision: string, id: string, settings: ServicePrincipalSettings): Promise<ServicePrincipalDirectory>;
  /** Removes a service principal: the platform revokes its keys and removes its access. */
  remove(revision: string, id: string): Promise<ServicePrincipalDirectory>;
  issueKey(revision: string, id: string, lifetimeDays: KeyLifetime): Promise<KeyIssue>;
  revokeKey(revision: string, id: string, keyId: string): Promise<ServicePrincipalDirectory>;
}

export const SERVICE_PRINCIPAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ACTOR_ID = /^(oidc|svc)-[a-f0-9]{64}$/;
const SERVICE_ACTOR_ID = /^svc-[a-f0-9]{64}$/;
const KEY = /^lask_[A-Za-z0-9_-]{43}$/;
const HINT = /^lask_…[A-Za-z0-9_-]{4}$/;

const isTime = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

/**
 * A name the form sends: 1 to 120 characters with no surrounding space and no control character. The platform
 * decides; this spares a request it would refuse.
 */
export function isServicePrincipalName(value: string): boolean {
  return value.length >= 1 && value.length <= SERVICE_PRINCIPAL_NAME_LENGTH && value === value.trim() && !/\p{Cc}/u.test(value);
}

export function readServicePrincipalDirectory(result: ServicePrincipalDirectory): ServicePrincipalDirectory {
  const invalid = () => new Error('The platform returned an invalid service principal list.');
  const validGraphs = (roles: readonly PlatformGraphRole[]) => Array.isArray(roles)
    && new Set(roles).size === roles.length && roles.every(role => graphRoles.includes(role));

  if (!result || typeof result.revision !== 'string' || !/^[a-f0-9]{64}$/.test(result.revision)
      || !Array.isArray(result.models) || !Array.isArray(result.servicePrincipals)) throw invalid();
  const modelIds = new Set<string>();
  for (const model of result.models) {
    if (!model || typeof model.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(model.id)
      || modelIds.has(model.id) || typeof model.editingEnabled !== 'boolean'
      || typeof model.requireGraphGrants !== 'boolean') throw invalid();
    modelIds.add(model.id);
  }
  const ids = new Set<string>();
  const keyIds = new Set<string>();
  for (const principal of result.servicePrincipals) {
    // The name is the platform's to judge: one it kept is shown as text, whatever its characters.
    if (!principal || typeof principal.id !== 'string' || !SERVICE_PRINCIPAL_ID.test(principal.id) || ids.has(principal.id)
      || typeof principal.name !== 'string' || !principal.name || principal.name.length > SERVICE_PRINCIPAL_NAME_LENGTH
      || !servicePrincipalRoles.includes(principal.role) || typeof principal.actorId !== 'string'
      || !SERVICE_ACTOR_ID.test(principal.actorId) || !isTime(principal.createdAt) || typeof principal.createdBy !== 'string'
      || !ACTOR_ID.test(principal.createdBy) || !Array.isArray(principal.grants) || !Array.isArray(principal.keys)) throw invalid();
    const granted = new Set<string>();
    for (const grant of principal.grants as readonly ModelGrant[]) {
      if (!grant || !modelIds.has(grant.modelId) || granted.has(grant.modelId) || !validGraphs(grant.readRoles)
        || !validGraphs(grant.writeRoles) || !grant.writeRoles.every(role => grant.readRoles.includes(role))) throw invalid();
      granted.add(grant.modelId);
    }
    for (const key of principal.keys) {
      if (!key || typeof key.id !== 'string' || !SERVICE_PRINCIPAL_ID.test(key.id) || keyIds.has(key.id)
        || typeof key.hint !== 'string' || !HINT.test(key.hint) || !isTime(key.createdAt) || typeof key.createdBy !== 'string'
        || !ACTOR_ID.test(key.createdBy) || !isTime(key.expiresAt)
        || (key.lastUsedAt !== undefined && !isTime(key.lastUsedAt))) throw invalid();
      keyIds.add(key.id);
    }
    ids.add(principal.id);
  }
  return result;
}

/**
 * The key a change returned, as the list after it holds it. It is shown once, so it must be the key the platform
 * keeps a digest of: for the service principal asked for, with the expiry and the last four characters listed.
 */
export function readIssuedKey(directory: ServicePrincipalDirectory, servicePrincipalId: string | undefined,
  created: { servicePrincipalId?: unknown; keyId?: unknown; key?: unknown; expiresAt?: unknown } | undefined): IssuedKey {
  const principal = directory.servicePrincipals.find(candidate => candidate.id === created?.servicePrincipalId);
  const listed = principal?.keys.find(key => key.id === created?.keyId);
  if (!principal || !listed || (servicePrincipalId !== undefined && principal.id !== servicePrincipalId)
      || typeof created?.key !== 'string' || !KEY.test(created.key) || created.expiresAt !== listed.expiresAt
      || listed.hint !== `lask_…${created.key.slice(-4)}`)
    throw new Error('The platform returned an invalid key.');
  return { servicePrincipalId: principal.id, keyId: listed.id, key: created.key, expiresAt: listed.expiresAt };
}

/** Whether a key is still accepted: the list holds no revoked key, and an expired one until it is revoked. */
export function keyInForce(key: ServiceKey, now = Date.now()): boolean {
  return Date.parse(key.expiresAt) > now;
}

/** A service principal reads only the models it has a grant on, whatever a model's own rule for members (PD-23). */
export function servicePrincipalGrant(model: MemberModel, grants: readonly ModelGrant[]): ModelGrant {
  return grants.find(grant => grant.modelId === model.id) ?? { modelId: model.id, readRoles: [], writeRoles: [] };
}

/**
 * A service principal's access to one model as Administration offers it (Req 14.8): none, the whole model read, or
 * the whole model read and changed. With no default to follow, a missing grant and an empty one both mean none.
 * `partial` is a grant of some graphs only, made outside this screen: it is shown and kept, never offered.
 */
export const servicePrincipalLevels = ['none', 'read', 'change'] as const;
export type ServicePrincipalLevel = typeof servicePrincipalLevels[number] | 'partial';

export function servicePrincipalLevel(modelId: string, grants: readonly ModelGrant[]): ServicePrincipalLevel {
  const level: AccessLevel = accessLevel(modelId, grants);
  return level === 'default' ? 'none' : level;
}

/** The grants a form stands for: none writes no grant, and a model left at `partial` keeps the grant it has. */
export function servicePrincipalGrants(levels: Readonly<Record<string, ServicePrincipalLevel>>,
  current: readonly ModelGrant[]): ModelGrant[] {
  return Object.entries(levels).flatMap(([modelId, level]): ModelGrant[] => {
    if (level === 'none') return [];
    if (level === 'partial') return current.filter(grant => grant.modelId === modelId);
    return [{ modelId, readRoles: graphRoles, writeRoles: level === 'change' ? graphRoles : [] }];
  });
}

/**
 * What a role and a grant let a program do with one model, as a preview: read and export what it is granted, and,
 * for an editor that reads the whole model and may change some of it, propose changes for a curator's review. The
 * platform decides each request again.
 */
export function servicePrincipalAccess(model: MemberModel, role: ServicePrincipalRole, grants: readonly ModelGrant[]) {
  const { readRoles, writeRoles } = servicePrincipalGrant(model, grants);
  const complete = graphRoles.every(graph => readRoles.includes(graph));
  return { read: readRoles.length > 0, propose: role === 'editor' && model.editingEnabled && complete && writeRoles.length > 0 };
}
