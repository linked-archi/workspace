import { describe, expect, it } from 'vitest';
import { graphRoles, type MemberModel } from '../src/sources/workspace-members';
import {
  isServicePrincipalListStale, isServicePrincipalName, keyInForce, readIssuedKey, readServicePrincipalDirectory,
  servicePrincipalAccess, servicePrincipalGrants, servicePrincipalLevel,
  type ServicePrincipalDirectory,
} from '../src/sources/workspace-service-principals';

const shop: MemberModel = { id: 'shop', editingEnabled: true, requireGraphGrants: true };
// A model every member reads without a grant: a service principal still needs one (PD-23).
const open: MemberModel = { id: 'legacy', editingEnabled: false, requireGraphGrants: false };
const all = [...graphRoles];
const PRINCIPAL = '0f8fad5b-d9cb-469f-a165-70867728950e';
const KEY_ID = '1f8fad5b-d9cb-469f-a165-70867728950e';
const KEY = 'lask_' + 'K'.repeat(39) + 'AbCd';
const directory = (): ServicePrincipalDirectory => ({
  revision: 'a'.repeat(64), models: [open, shop],
  servicePrincipals: [{
    id: PRINCIPAL, name: 'Nightly import', role: 'editor', actorId: 'svc-' + '2'.repeat(64),
    grants: [{ modelId: 'shop', readRoles: all, writeRoles: ['model', 'views'] }],
    createdAt: '2026-12-18T10:00:00Z', createdBy: 'oidc-' + '1'.repeat(64),
    keys: [{ id: KEY_ID, hint: 'lask_…AbCd', createdAt: '2026-12-18T10:00:00Z', createdBy: 'oidc-' + '1'.repeat(64),
      expiresAt: '2027-03-18T10:00:00Z', lastUsedAt: '2026-12-18T11:00:00Z' }],
  }],
});

describe('workspace service principals (Req 14.8)', () => {
  it('accepts the platform list and refuses one that does not hold together', () => {
    expect(readServicePrincipalDirectory(directory())).toEqual(directory());
    // The name is the platform's to judge: one it kept is taken as text.
    const named = directory();
    Object.assign(named.servicePrincipals[0]!, { name: '<b>Import</b> ' });
    expect(readServicePrincipalDirectory(named).servicePrincipals[0]!.name).toBe('<b>Import</b> ');
    const broken: ((list: any) => void)[] = [
      list => { list.revision = 'stale'; },
      list => { list.models.push({ ...shop }); },
      list => { list.servicePrincipals = undefined; },
      list => { list.servicePrincipals.push({ ...list.servicePrincipals[0], keys: [] }); },
      list => { list.servicePrincipals[0].id = 'nightly'; },
      list => { list.servicePrincipals[0].name = ''; },
      list => { list.servicePrincipals[0].name = 'n'.repeat(121); },
      // A program is never a curator or an administrator.
      list => { list.servicePrincipals[0].role = 'curator'; },
      list => { list.servicePrincipals[0].actorId = 'oidc-' + '2'.repeat(64); },
      list => { list.servicePrincipals[0].createdAt = 'today'; },
      list => { list.servicePrincipals[0].createdBy = 'admin'; },
      list => { list.servicePrincipals[0].grants[0].modelId = 'elsewhere'; },
      list => { list.servicePrincipals[0].grants.push({ ...list.servicePrincipals[0].grants[0] }); },
      list => { list.servicePrincipals[0].grants[0].readRoles = ['model', 'secrets']; },
      list => { list.servicePrincipals[0].grants[0].readRoles = ['model']; },
      list => { list.servicePrincipals[0].keys = undefined; },
      list => { list.servicePrincipals[0].keys[0].id = 'key-1'; },
      list => { list.servicePrincipals[0].keys.push({ ...list.servicePrincipals[0].keys[0] }); },
      // A list never holds a key or a digest of one in place of its hint.
      list => { list.servicePrincipals[0].keys[0].hint = KEY; },
      list => { list.servicePrincipals[0].keys[0].hint = 'lask_...AbCd'; },
      list => { list.servicePrincipals[0].keys[0].expiresAt = 'later'; },
      list => { list.servicePrincipals[0].keys[0].lastUsedAt = 'yesterday'; },
      list => { list.servicePrincipals[0].keys[0].createdBy = 'svc-'; },
    ];
    for (const change of broken) {
      const list = structuredClone(directory());
      change(list);
      expect(() => readServicePrincipalDirectory(list)).toThrow('invalid service principal list');
    }
    expect(() => readServicePrincipalDirectory(null as unknown as ServicePrincipalDirectory)).toThrow('invalid service principal list');
  });

  it('takes an issued key only as the list after the change holds it', () => {
    const shown = directory();
    const created = { servicePrincipalId: PRINCIPAL, keyId: KEY_ID, key: KEY, expiresAt: '2027-03-18T10:00:00Z' };
    expect(readIssuedKey(shown, PRINCIPAL, created)).toEqual(created);
    expect(readIssuedKey(shown, undefined, created)).toEqual(created);
    for (const invalid of [undefined, { ...created, key: undefined }, { ...created, key: 'lask_' + 'K'.repeat(42) },
      { ...created, key: 'eyJ' + 'K'.repeat(45) }, { ...created, key: 'lask_' + 'K'.repeat(39) + 'WxYz' },
      { ...created, keyId: '2f8fad5b-d9cb-469f-a165-70867728950e' }, { ...created, servicePrincipalId: KEY_ID },
      { ...created, expiresAt: '2027-03-18T10:00:01Z' }])
      expect(() => readIssuedKey(shown, PRINCIPAL, invalid)).toThrow('invalid key');
    expect(() => readIssuedKey(shown, KEY_ID, created)).toThrow('invalid key');
  });

  it('counts a key in force until it expires', () => {
    const [key] = directory().servicePrincipals[0]!.keys;
    expect(keyInForce(key!, Date.parse('2027-03-18T09:59:59Z'))).toBe(true);
    expect(keyInForce(key!, Date.parse('2027-03-18T10:00:00Z'))).toBe(false);
  });

  it('offers no access, read, or read and change per model, and keeps a partial grant as it is', () => {
    const read = { modelId: 'shop', readRoles: all, writeRoles: [] };
    const change = { modelId: 'shop', readRoles: all, writeRoles: all };
    const partial = { modelId: 'shop', readRoles: all, writeRoles: ['model', 'views'] as const };
    // With no model default to follow, a missing grant and an empty one are the same: none.
    expect(servicePrincipalLevel('shop', [])).toBe('none');
    expect(servicePrincipalLevel('shop', [{ modelId: 'shop', readRoles: [], writeRoles: [] }])).toBe('none');
    expect(servicePrincipalLevel('shop', [read])).toBe('read');
    expect(servicePrincipalLevel('shop', [change])).toBe('change');
    expect(servicePrincipalLevel('shop', [partial])).toBe('partial');

    // None writes no grant at all.
    expect(servicePrincipalGrants({ legacy: 'none', shop: 'change' }, [])).toEqual([change]);
    expect(servicePrincipalGrants({ legacy: 'read', shop: 'none' }, [change])).toEqual([{ ...read, modelId: 'legacy' }]);
    expect(servicePrincipalGrants({ shop: 'partial' }, [partial])).toEqual([partial]);
    expect(servicePrincipalGrants({ shop: 'partial' }, [])).toEqual([]);
  });

  it('previews what a role and a grant let a program do', () => {
    const full = [{ modelId: 'shop', readRoles: all, writeRoles: all }];
    expect(servicePrincipalAccess(shop, 'editor', full)).toEqual({ read: true, propose: true });
    expect(servicePrincipalAccess(shop, 'analyst', full)).toEqual({ read: true, propose: false });
    expect(servicePrincipalAccess(shop, 'viewer', full)).toEqual({ read: true, propose: false });
    // A model members read without a grant is closed to a program without one.
    expect(servicePrincipalAccess(open, 'editor', [])).toEqual({ read: false, propose: false });
    // A proposal needs the whole model read, a graph to change, and editing turned on.
    expect(servicePrincipalAccess(shop, 'editor', [{ modelId: 'shop', readRoles: ['model', 'views'], writeRoles: ['views'] }]))
      .toEqual({ read: true, propose: false });
    expect(servicePrincipalAccess(shop, 'editor', [{ modelId: 'shop', readRoles: all, writeRoles: [] }]))
      .toEqual({ read: true, propose: false });
    expect(servicePrincipalAccess(open, 'editor', [{ modelId: 'legacy', readRoles: all, writeRoles: all }]))
      .toEqual({ read: true, propose: false });
  });

  it('checks a name as the platform does, and tells a stale list from other refusals', () => {
    expect(isServicePrincipalName('Nightly import')).toBe(true);
    expect(isServicePrincipalName('n'.repeat(120))).toBe(true);
    for (const name of ['', ' Nightly', 'Nightly ', 'n'.repeat(121), 'Night\u0007ly', 'Night\nly'])
      expect(isServicePrincipalName(name)).toBe(false);
    expect(isServicePrincipalListStale({ status: 412 })).toBe(true);
    expect(isServicePrincipalListStale({ status: 409 })).toBe(false);
    expect(isServicePrincipalListStale(null)).toBe(false);
  });
});
