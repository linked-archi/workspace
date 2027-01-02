import { PERSON_NAME_LENGTH, isShownName } from './account';
import type { PlatformGraphRole } from './model-source';

/** Whether a member list was refused because it changed since the revision a change was prepared against. */
export function isMemberListStale(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status === 412;
}

export const workspaceRoles = ['viewer', 'analyst', 'editor', 'curator', 'administrator'] as const;
export type WorkspaceRole = typeof workspaceRoles[number];
export const graphRoles: readonly PlatformGraphRole[] = ['model', 'semantic', 'views', 'provenance'];

export interface MemberModel {
  readonly id: string;
  readonly editingEnabled: boolean;
  readonly requireGraphGrants: boolean;
}

export interface ModelGrant {
  readonly modelId: string;
  readonly readRoles: readonly PlatformGraphRole[];
  readonly writeRoles: readonly PlatformGraphRole[];
}

export interface MemberSettings {
  readonly role: WorkspaceRole;
  readonly grants: readonly ModelGrant[];
}

export interface WorkspaceMember extends MemberSettings {
  readonly id: string;
  readonly issuer: string;
  readonly subject: string;
  readonly self: boolean;
  /** The name that other members see for the member (PD-31). Absent for a member without a name. */
  readonly name?: string;
  /** The address the identity provider verified at the member's last sign-in, when it reported one. */
  readonly email?: string;
  readonly lastSignInAt?: string;
}

/** An address invited with a role and model access, neither accepted, revoked nor expired (Req 14.4). */
export interface MemberInvitation extends MemberSettings {
  readonly id: string;
  readonly email: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface MemberDirectory {
  readonly revision: string;
  readonly models: readonly MemberModel[];
  readonly members: readonly WorkspaceMember[];
  /** Absent where the platform offers no invitations. */
  readonly invitations?: readonly MemberInvitation[];
}

/** An invitation just made. Its link exists here and in what the administrator sends: the platform keeps a digest. */
export interface CreatedInvitation {
  readonly id: string;
  readonly email: string;
  readonly link: string;
  readonly expiresAt: string;
}

/**
 * A hosted workspace's members (Req 14.4). Each change names the revision of the list it was prepared against
 * and returns the list as it is afterwards. The platform refuses a change against an older revision.
 */
export interface WorkspaceMembers {
  list(): Promise<MemberDirectory>;
  add(revision: string, subject: string, settings: MemberSettings): Promise<MemberDirectory>;
  update(revision: string, id: string, settings: MemberSettings): Promise<MemberDirectory>;
  remove(revision: string, id: string): Promise<MemberDirectory>;
  invite(revision: string, email: string, settings: MemberSettings):
    Promise<{ readonly directory: MemberDirectory; readonly invitation: CreatedInvitation }>;
  revokeInvitation(revision: string, id: string): Promise<MemberDirectory>;
}

export const INVITATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One address, as the platform accepts it for an invitation. */
export function isEmailAddress(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 3 && value.length <= 254 && /^[^\s@<>()[\],;:\\"]+@[^\s@<>()[\],;:\\"]+$/.test(value);
}

const isTime = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function readMemberDirectory(result: MemberDirectory): MemberDirectory {
  const invalid = () => new Error('The platform returned an invalid workspace member list.');
  const validGraphs = (roles: readonly PlatformGraphRole[]) => Array.isArray(roles)
    && new Set(roles).size === roles.length && roles.every(role => graphRoles.includes(role));

  if (!result || typeof result.revision !== 'string' || !/^[a-f0-9]{64}$/.test(result.revision)
      || !Array.isArray(result.models) || !Array.isArray(result.members)
      || (result.invitations !== undefined && !Array.isArray(result.invitations))) throw invalid();
  const modelIds = new Set<string>();
  for (const model of result.models) {
    if (!model || typeof model.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(model.id)
      || modelIds.has(model.id) || typeof model.editingEnabled !== 'boolean'
      || typeof model.requireGraphGrants !== 'boolean') throw invalid();
    modelIds.add(model.id);
  }
  const checkSettings = (settings: MemberSettings) => {
    if (!workspaceRoles.includes(settings.role) || !Array.isArray(settings.grants)) throw invalid();
    const granted = new Set<string>();
    for (const grant of settings.grants as readonly ModelGrant[]) {
      if (!grant || !modelIds.has(grant.modelId) || granted.has(grant.modelId) || !validGraphs(grant.readRoles)
        || !validGraphs(grant.writeRoles) || !grant.writeRoles.every(role => grant.readRoles.includes(role))) throw invalid();
      granted.add(grant.modelId);
    }
  };
  const memberIds = new Set<string>();
  for (const member of result.members) {
    if (!member || typeof member.id !== 'string' || !/^oidc-[a-f0-9]{64}$/.test(member.id) || memberIds.has(member.id)
      || typeof member.subject !== 'string' || !member.subject || typeof member.issuer !== 'string' || !member.issuer
      || typeof member.self !== 'boolean' || (member.email !== undefined && !isEmailAddress(member.email))
      || (member.name !== undefined && !isShownName(member.name, PERSON_NAME_LENGTH))
      || (member.lastSignInAt !== undefined && !isTime(member.lastSignInAt))) throw invalid();
    checkSettings(member);
    memberIds.add(member.id);
  }
  const invitationIds = new Set<string>();
  for (const invitation of result.invitations ?? []) {
    if (!invitation || typeof invitation.id !== 'string' || !INVITATION_ID.test(invitation.id) || invitationIds.has(invitation.id)
      || !isEmailAddress(invitation.email) || !isTime(invitation.createdAt) || !isTime(invitation.expiresAt)) throw invalid();
    checkSettings(invitation);
    invitationIds.add(invitation.id);
  }
  return result;
}

/** Missing grants follow the model binding's default. An explicit empty grant always denies access. */
export function effectiveGrant(model: MemberModel, grants: readonly ModelGrant[]): ModelGrant {
  return grants.find(grant => grant.modelId === model.id) ?? {
    modelId: model.id, readRoles: model.requireGraphGrants ? [] : graphRoles, writeRoles: [],
  };
}

/**
 * A member's access to one model as Administration offers it (Req 14.4): the model's own rule, none, the whole
 * model read, or the whole model read and changed. `partial` is a grant of some graphs only, made outside this
 * screen: it is shown and kept, never offered.
 */
export const accessLevels = ['default', 'none', 'read', 'change'] as const;
export type AccessLevel = typeof accessLevels[number] | 'partial';

export function accessLevel(modelId: string, grants: readonly ModelGrant[]): AccessLevel {
  const grant = grants.find(candidate => candidate.modelId === modelId);
  if (!grant) return 'default';
  if (!grant.readRoles.length) return 'none';
  const whole = (roles: readonly PlatformGraphRole[]) => graphRoles.every(graph => roles.includes(graph));
  if (!whole(grant.readRoles)) return 'partial';
  return grant.writeRoles.length ? whole(grant.writeRoles) ? 'change' : 'partial' : 'read';
}

/** The access to a model that a role can use in full: an editor, a curator and an administrator also change it. */
export function roleLevel(role: WorkspaceRole): AccessLevel {
  return role === 'viewer' || role === 'analyst' ? 'read' : 'change';
}

/** The grants a member form stands for. A model left at `partial` keeps the grant the member already has. */
export function levelGrants(levels: Readonly<Record<string, AccessLevel>>, current: readonly ModelGrant[]): ModelGrant[] {
  return Object.entries(levels).flatMap(([modelId, level]): ModelGrant[] => {
    if (level === 'default') return [];
    if (level === 'partial') return current.filter(grant => grant.modelId === modelId);
    return [{ modelId, readRoles: level === 'none' ? [] : graphRoles, writeRoles: level === 'change' ? graphRoles : [] }];
  });
}

/** Preview the Workspace operations permitted by the form. Publication also checks the actual candidate and branch. */
export function memberAccess(model: MemberModel, role: WorkspaceRole, grants: readonly ModelGrant[]) {
  const { readRoles, writeRoles } = effectiveGrant(model, grants);
  const review = role === 'administrator' || role === 'curator';
  const complete = graphRoles.every(graph => readRoles.includes(graph));
  const submit = model.editingEnabled && complete && writeRoles.length > 0 && (review || role === 'editor');
  return { open: readRoles.includes('model'), diagram: submit && writeRoles.includes('views'), submit, publish: submit && review };
}
