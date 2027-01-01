import { describe, expect, it } from 'vitest';
import {
  accessLevel, effectiveGrant, graphRoles, isEmailAddress, isMemberListStale, levelGrants, memberAccess, readMemberDirectory,
  type MemberDirectory, type MemberModel,
} from '../src/sources/workspace-members';

const shop: MemberModel = { id: 'shop', editingEnabled: true, requireGraphGrants: true };
const legacy: MemberModel = { id: 'legacy', editingEnabled: false, requireGraphGrants: false };
const all = [...graphRoles];
const directory = (): MemberDirectory => ({
  revision: 'a'.repeat(64), models: [legacy, shop],
  members: [{
    id: 'oidc-' + '1'.repeat(64), issuer: 'https://identity.example.test', subject: 'curator', self: true, role: 'curator',
    grants: [{ modelId: 'shop', readRoles: all, writeRoles: ['model', 'views'] }],
  }],
});

describe('workspace members (Req 14.4)', () => {
  it('accepts the platform member list and refuses one that does not hold together', () => {
    expect(readMemberDirectory(directory())).toEqual(directory());
    const broken: ((list: any) => void)[] = [
      list => { list.revision = 'stale'; },
      list => { list.models.push({ ...shop }); },
      list => { list.models[0].editingEnabled = 'yes'; },
      list => { list.members.push({ ...list.members[0] }); },
      list => { list.members[0].id = 'curator'; },
      list => { list.members[0].role = 'owner'; },
      list => { list.members[0].subject = ''; },
      list => { list.members[0].self = undefined; },
      list => { list.members[0].grants[0].modelId = 'elsewhere'; },
      list => { list.members[0].grants.push({ ...list.members[0].grants[0] }); },
      list => { list.members[0].grants[0].readRoles = ['model', 'model']; },
      list => { list.members[0].grants[0].readRoles = ['model', 'secrets']; },
      list => { list.members[0].grants[0].readRoles = ['model']; },
    ];
    for (const change of broken) {
      const list = structuredClone(directory());
      change(list);
      expect(() => readMemberDirectory(list)).toThrow('invalid workspace member list');
    }
    expect(() => readMemberDirectory(null as unknown as MemberDirectory)).toThrow('invalid workspace member list');
  });

  it('applies the model default where a member has no grant, and denies on an empty grant', () => {
    expect(effectiveGrant(legacy, [])).toEqual({ modelId: 'legacy', readRoles: all, writeRoles: [] });
    expect(effectiveGrant(shop, [])).toEqual({ modelId: 'shop', readRoles: [], writeRoles: [] });
    const denied = { modelId: 'legacy', readRoles: [], writeRoles: [] };
    expect(effectiveGrant(legacy, [denied])).toBe(denied);
  });

  it('offers access per model and keeps a partial grant as it is', () => {
    const read = { modelId: 'shop', readRoles: all, writeRoles: [] };
    const change = { modelId: 'shop', readRoles: all, writeRoles: all };
    const partial = { modelId: 'shop', readRoles: all, writeRoles: ['model', 'views'] as const };
    expect(accessLevel('shop', [])).toBe('default');
    expect(accessLevel('shop', [{ modelId: 'shop', readRoles: [], writeRoles: [] }])).toBe('none');
    expect(accessLevel('shop', [read])).toBe('read');
    expect(accessLevel('shop', [change])).toBe('change');
    expect(accessLevel('shop', [partial])).toBe('partial');
    expect(accessLevel('shop', [{ modelId: 'shop', readRoles: ['model'], writeRoles: [] }])).toBe('partial');

    expect(levelGrants({ legacy: 'default', shop: 'change' }, [])).toEqual([change]);
    expect(levelGrants({ legacy: 'none', shop: 'read' }, [change]))
      .toEqual([{ modelId: 'legacy', readRoles: [], writeRoles: [] }, read]);
    // A grant of some graphs, made outside this screen, survives a change to the member's role.
    expect(levelGrants({ legacy: 'default', shop: 'partial' }, [partial])).toEqual([partial]);
    expect(levelGrants({ shop: 'partial' }, [])).toEqual([]);
  });

  it('previews what a role and a grant allow in the workspace', () => {
    const full = [{ modelId: 'shop', readRoles: all, writeRoles: all }];
    expect(memberAccess(shop, 'administrator', full)).toEqual({ open: true, diagram: true, submit: true, publish: true });
    expect(memberAccess(shop, 'curator', full)).toEqual({ open: true, diagram: true, submit: true, publish: true });
    expect(memberAccess(shop, 'editor', full)).toEqual({ open: true, diagram: true, submit: true, publish: false });
    expect(memberAccess(shop, 'analyst', full)).toEqual({ open: true, diagram: false, submit: false, publish: false });
    // Without the views graph a member edits facts, not diagram geometry.
    expect(memberAccess(shop, 'editor', [{ modelId: 'shop', readRoles: all, writeRoles: ['model', 'semantic'] }]))
      .toEqual({ open: true, diagram: false, submit: true, publish: false });
    // A partial read opens a read-only projection, and only with the model graph.
    expect(memberAccess(shop, 'curator', [{ modelId: 'shop', readRoles: ['model', 'views'], writeRoles: ['views'] }]))
      .toEqual({ open: true, diagram: false, submit: false, publish: false });
    expect(memberAccess(shop, 'curator', [{ modelId: 'shop', readRoles: ['views'], writeRoles: [] }]).open).toBe(false);
    expect(memberAccess(shop, 'administrator', [])).toEqual({ open: false, diagram: false, submit: false, publish: false });
    // Editing is off for the model, whatever the grant says.
    expect(memberAccess(legacy, 'administrator', [{ modelId: 'legacy', readRoles: all, writeRoles: all }]))
      .toEqual({ open: true, diagram: false, submit: false, publish: false });
  });

  it('reads the names, addresses and sign-in times of members, and pending invitations (Req 14.4)', () => {
    const member = { ...directory().members[0]!, name: 'Robin Example', email: 'curator@example.test', lastSignInAt: '2026-12-10T09:00:00Z' };
    const invitation = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', email: 'new@example.test', role: 'viewer' as const,
      grants: [{ modelId: 'legacy', readRoles: all, writeRoles: [] }], createdAt: '2026-12-10T10:00:00Z', expiresAt: '2026-12-17T10:00:00Z' };
    const listed = { ...directory(), members: [member], invitations: [invitation] };
    expect(readMemberDirectory(listed)).toEqual(listed);
    for (const invalid of [
      { ...listed, members: [{ ...member, email: 'curator' }] },
      { ...listed, members: [{ ...member, name: ' ' }] },
      { ...listed, members: [{ ...member, name: 'a'.repeat(81) }] },
      { ...listed, members: [{ ...member, name: 'Robin\nExample' }] },
      { ...listed, invitations: [{ ...invitation, role: 'owner' }] },
      { ...listed, invitations: [{ ...invitation, createdAt: undefined }] },
      { ...listed, invitations: {} },
    ]) expect(() => readMemberDirectory(invalid as unknown as MemberDirectory)).toThrow('invalid workspace member list');
    expect(['invitee@example.test', 'Ä.Name+tag@sub.example.test'].every(isEmailAddress)).toBe(true);
    expect(['invitee', '@example.test', 'a b@example.test', 'a@b@example.test', 'x@y, z@w', `${'a'.repeat(251)}@b.c`]
      .some(isEmailAddress)).toBe(false);
  });

  it('recognises a refusal caused by a changed list', () => {
    expect(isMemberListStale(Object.assign(new Error('changed'), { status: 412 }))).toBe(true);
    expect(isMemberListStale(Object.assign(new Error('forbidden'), { status: 403 }))).toBe(false);
    expect(isMemberListStale(undefined)).toBe(false);
  });
});
