import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import AdminScreen from '../src/features/admin/AdminScreen.vue';
import { createTranslator } from '../src/i18n';
import { graphRoles, type MemberModel, type ModelGrant } from '../src/sources/workspace-members';
import type {
  KeyLifetime, ServiceKey, ServicePrincipal, ServicePrincipalDirectory, ServicePrincipalSettings,
} from '../src/sources/workspace-service-principals';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

const all = [...graphRoles];
const SHOP: MemberModel = { id: 'shop', editingEnabled: true, requireGraphGrants: true };
// A model every member reads without a grant: a service principal still needs one (PD-23).
const LEGACY: MemberModel = { id: 'legacy', editingEnabled: false, requireGraphGrants: false };
const ADMIN = 'oidc-' + '1'.repeat(64);
const uuid = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-000000000000`;
const key = (digit: string, last: string, expiresAt: string, lastUsedAt?: string): ServiceKey => ({
  id: uuid(digit), hint: `lask_…${last}`, createdAt: '2026-12-18T10:00:00Z', createdBy: ADMIN, expiresAt,
  ...(lastUsedAt ? { lastUsedAt } : {}),
});
const principal = (digit: string, name: string, role: ServicePrincipal['role'], grants: ModelGrant[], keys: ServiceKey[]): ServicePrincipal => ({
  id: uuid(digit), name, role, grants, keys, actorId: 'svc-' + digit.repeat(64), createdAt: '2026-12-18T10:00:00Z', createdBy: ADMIN,
});
// One program at the limit of two keys in force, one with a key in force and an expired one.
const IMPORTER = principal('1', 'Nightly import', 'editor', [{ modelId: 'shop', readRoles: all, writeRoles: all }],
  [key('a', 'AbCd', '2099-03-18T10:00:00Z', '2026-12-18T11:00:00Z'), key('b', 'EfGh', '2099-06-18T10:00:00Z')]);
const READER = principal('2', 'Report robot', 'viewer', [{ modelId: 'shop', readRoles: all, writeRoles: ['model', 'views'] }],
  [key('c', 'IjKl', '2020-01-01T10:00:00Z'), key('d', 'MnOp', '2099-01-01T10:00:00Z')]);
const NEW_KEY = 'lask_' + 'N'.repeat(39) + 'WxYz';
const listed = (revision: string, ...servicePrincipals: ServicePrincipal[]): ServicePrincipalDirectory =>
  ({ revision: revision.repeat(64), models: [LEGACY, SHOP], servicePrincipals });
const refusal = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** A hosted session over the stub model, with the service principals the platform would keep for its workspace. */
async function hosted(manage = true) {
  const source = createStubSource();
  const state: { list: ServicePrincipalDirectory | Error } = { list: listed('a', IMPORTER, READER) };
  const current = () => {
    if (state.list instanceof Error) throw state.list;
    return state.list;
  };
  const issue = (id: string, lifetime: KeyLifetime) => {
    const expiresAt = new Date(Date.parse('2026-12-18T10:00:00Z') + lifetime * 86_400_000).toISOString().replace('.000Z', 'Z');
    return { servicePrincipalId: id, keyId: uuid('e'), key: NEW_KEY, expiresAt };
  };
  const principals = {
    list: vi.fn(async () => current()),
    create: vi.fn(async (_revision: string, settings: ServicePrincipalSettings, lifetime: KeyLifetime) => {
      const issued = issue(uuid('3'), lifetime);
      const created = principal('3', settings.name, settings.role, [...settings.grants],
        [key('e', 'WxYz', issued.expiresAt)]);
      state.list = listed('b', IMPORTER, created, READER);
      return { directory: state.list, key: issued };
    }),
    update: vi.fn(async (_revision: string, id: string, settings: ServicePrincipalSettings) => {
      state.list = listed('c', ...current().servicePrincipals.map(item => item.id === id ? { ...item, ...settings } : item));
      return state.list;
    }),
    remove: vi.fn(async (_revision: string, id: string) => {
      state.list = listed('d', ...current().servicePrincipals.filter(item => item.id !== id));
      return state.list;
    }),
    issueKey: vi.fn(async (_revision: string, id: string, lifetime: KeyLifetime) => {
      const issued = issue(id, lifetime);
      state.list = listed('e', ...current().servicePrincipals.map(item => item.id === id
        ? { ...item, keys: [...item.keys, key('e', 'WxYz', issued.expiresAt)] } : item));
      return { directory: state.list, key: issued };
    }),
    revokeKey: vi.fn(async (_revision: string, id: string, keyId: string) => {
      state.list = listed('f', ...current().servicePrincipals.map(item => item.id === id
        ? { ...item, keys: item.keys.filter(listedKey => listedKey.id !== keyId) } : item));
      return state.list;
    }),
  };
  const capabilities = vi.fn(async () => ({
    ...await source.capabilities(), ...(manage ? { administer: true, manageServicePrincipals: true } : {}),
  }));
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({
    ...source, capabilities,
    open: async ref => {
      const model = await source.open(ref);
      const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
      return { ...model, platform: { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, servicePrincipals: principals,
        branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() } };
    },
  });
  mounted = createApp(AdminScreen);
  mounted.use(pinia);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const button = (name: string) => [...root.querySelectorAll('button')].find(item => item.textContent?.trim() === name);
  const labelled = (label: string) => root.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const click = async (target: HTMLElement | null | undefined) => {
    expect(target).toBeTruthy();
    target!.click();
    await settle();
  };
  const fill = async (label: string, value: string) => {
    const field = labelled(label) as HTMLInputElement | HTMLSelectElement;
    field.value = value;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
    await nextTick();
  };
  // A cell's text as read aloud: each piece of text once, apart from the next.
  const text = (cell: Element) => {
    const pieces: string[] = [];
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? '');
    return pieces.map(piece => piece.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
  };
  const rows = () => [...root.querySelectorAll('.law-service-principals tbody tr')].map(row => [...row.children].map(text));
  return { button, click, fill, labelled, principals, root, rows, session, state };
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('lists service principals with their access and keys, and offers nothing without the capability (Req 14.8)', async () => {
  const { button, labelled, principals, root, rows } = await hosted();
  expect(root.querySelector('.law-service-principals h2')?.textContent).toBe('Service principals');
  expect(principals.list).toHaveBeenCalledOnce();
  const [importer, reader] = rows();
  expect(importer![0]).toMatch(/^Nightly import Created /);
  expect(importer![1]).toBe('Editor');
  // A model members read without a grant is closed to a program without one.
  expect(importer![2]).toBe('legacy No access. shop Reads and changes the model. '
    + 'Can: read and export it, propose changes for review.');
  expect(importer![3]).toMatch(/^lask_…AbCd Expires .+ Last used .+ Revoke lask_…EfGh Expires .+ Not used yet Revoke /);
  expect(importer![3]).toContain('Two keys are in force: revoke one to issue another.');
  // The role decides what a grant allows: a viewer with a partial grant reads and never proposes.
  expect(reader![2]).toBe('legacy No access. shop Reads these graphs: model, semantic, views, provenance. Changes: model, views. '
    + 'Can: read and export it.');
  // An expired key stays listed until revoked, and does not count against the two in force.
  expect(reader![3]).toMatch(/^lask_…IjKl Expired .+ Not used yet Revoke lask_…MnOp Expires /);
  expect(reader![3]).not.toContain('Two keys are in force');
  expect((labelled('New key for Nightly import') as HTMLButtonElement).disabled).toBe(true);
  expect((labelled('New key for Report robot') as HTMLButtonElement).disabled).toBe(false);
  expect(button('New service principal')).toBeTruthy();

  mounted?.unmount();
  await stop?.();
  document.body.replaceChildren();
  const without = await hosted(false);
  expect(without.root.querySelector('.law-service-principals')).toBeNull();
  expect(without.principals.list).not.toHaveBeenCalled();
});

it('creates a service principal and shows its key once, until Done (Req 14.8, Req 16.2)', async () => {
  const { button, click, fill, labelled, principals, root, session } = await hosted();
  await click(button('New service principal'));
  const create = button('Create and issue a key') as HTMLButtonElement;
  expect(create.disabled).toBe(true);
  await fill('Name', '   ');
  expect(create.disabled).toBe(true);
  await fill('Name', '  Catalog sync  ');
  expect(create.disabled).toBe(false);
  await fill('Role', 'editor');
  await fill('Access to shop', 'change');
  expect(labelled('Access to legacy')?.getAttribute('aria-describedby')).toBeTruthy();
  expect([...(labelled('Access to legacy') as HTMLSelectElement).options].map(option => option.textContent))
    .toEqual(['No access', 'Read', 'Read and change']);
  await fill('Key lifetime', '365');
  await click(create);
  expect(principals.create).toHaveBeenCalledWith('a'.repeat(64),
    { name: 'Catalog sync', role: 'editor', grants: [{ modelId: 'shop', readRoles: all, writeRoles: all }] }, 365);
  const shown = root.querySelector('.law-service-principals-key')!;
  expect(shown.getAttribute('role')).toBe('status');
  expect(shown.querySelector('h3')?.textContent).toBe('Key for Catalog sync');
  expect((labelled('Key') as HTMLInputElement).value).toBe(NEW_KEY);
  expect((labelled('Key') as HTMLInputElement).readOnly).toBe(true);
  expect(shown.textContent).toContain('It is shown only now and expires on');
  // The key stays with the section: the store holds the list, which has its hint only.
  expect(JSON.stringify(session.servicePrincipalDirectory)).not.toContain(NEW_KEY);
  expect(JSON.stringify(session.servicePrincipalDirectory)).toContain('lask_…WxYz');

  const writeText = vi.fn(async (_text: string) => undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await click(button('Copy key'));
  expect(writeText).toHaveBeenCalledWith(NEW_KEY);
  expect(shown.textContent).toContain('Key copied.');
  await click(button('Done'));
  expect(root.querySelector('.law-service-principals-key')).toBeNull();
  expect(root.innerHTML).not.toContain(NEW_KEY.slice(5, 20));
  expect([...root.querySelectorAll('input')].some(input => input.value === NEW_KEY)).toBe(false);
});

it('keeps its buttons above the list, also while a form is open or a key is shown (Req 14.8)', async () => {
  const { button, click, fill, labelled, root } = await hosted();
  const inSight = () => {
    for (const name of ['New service principal', 'Reload service principals']) {
      expect((button(name) as HTMLButtonElement).disabled).toBe(false);
      expect(button(name)!.compareDocumentPosition(root.querySelector('.law-service-principals table')!) & Node.DOCUMENT_POSITION_FOLLOWING)
        .toBeTruthy();
    }
  };
  const primary = () => [...root.querySelectorAll('.law-service-principals .law-primary')].map(item => item.textContent?.trim());
  inSight();
  expect(primary()).toEqual(['New service principal']);
  await click(labelled('Change Report robot'));
  inSight();
  expect(primary()).toEqual(['Save service principal']);
  // Another form takes its place, without closing it first.
  await click(labelled('New key for Report robot'));
  expect([...root.querySelectorAll('.law-service-principals-form h3')].map(item => item.textContent)).toEqual(['New key for Report robot']);
  inSight();
  expect(primary()).toEqual(['Issue key']);
  await click(button('New service principal'));
  expect([...root.querySelectorAll('.law-service-principals-form h3')].map(item => item.textContent)).toEqual(['New service principal']);
  await fill('Name', 'Catalog sync');
  // Pressed again, the button of the open form leaves what was typed.
  await click(button('New service principal'));
  expect((labelled('Name') as HTMLInputElement).value).toBe('Catalog sync');
  // A row that asks to confirm leaves the open form as it is.
  await click(labelled('Remove Nightly import'));
  expect((labelled('Name') as HTMLInputElement).value).toBe('Catalog sync');
  await click(button('Create and issue a key'));
  inSight();
  expect(primary()).toEqual(['Copy key']);
  expect(root.querySelector('.law-service-principals-key')!.previousElementSibling).toBe(button('New service principal')!.parentElement);
});

it('moves the focus into a form or to a new key, and back to the button that opened it (Req 15.1)', async () => {
  const { button, click, labelled } = await hosted();
  await click(labelled('Change Report robot'));
  expect(document.activeElement).toBe(labelled('Name'));
  await click(button('Cancel'));
  expect(document.activeElement).toBe(labelled('Change Report robot'));
  await click(labelled('New key for Report robot'));
  expect(document.activeElement).toBe(labelled('Key lifetime'));
  await click(button('Issue key'));
  // The key is shown only now: the focus goes to it, and not to its row, which can be far below.
  expect(document.activeElement).toBe(labelled('Key'));
  await click(button('Done'));
  // Two keys are in force now, so the button that opened the form takes no focus.
  expect((labelled('New key for Report robot') as HTMLButtonElement).disabled).toBe(true);
  expect(document.activeElement).toBe(button('New service principal'));
});

it('issues a new key with its lifetime, then revokes a key and removes a service principal, each confirmed (Req 14.8)', async () => {
  const { button, click, fill, labelled, principals, root, rows } = await hosted();
  await click(labelled('New key for Report robot'));
  expect(root.querySelector('.law-service-principals-form h3')?.textContent).toBe('New key for Report robot');
  expect((labelled('Key lifetime') as HTMLSelectElement).value).toBe('90');
  await fill('Key lifetime', '30');
  await click(button('Issue key'));
  expect(principals.issueKey).toHaveBeenCalledWith('a'.repeat(64), uuid('2'), 30);
  expect((labelled('Key') as HTMLInputElement).value).toBe(NEW_KEY);
  expect(rows()[1]![3]).toContain('lask_…WxYz');

  // Another action drops the key shown.
  await click(labelled('Revoke key lask_…IjKl of Report robot'));
  expect(root.querySelector('.law-service-principals-key')).toBeNull();
  expect(principals.revokeKey).not.toHaveBeenCalled();
  await click(button('Revoke key'));
  expect(principals.revokeKey).toHaveBeenCalledWith('e'.repeat(64), uuid('2'), uuid('c'));
  expect(rows()[1]![3]).not.toContain('IjKl');

  await click(labelled('Remove Nightly import'));
  expect(principals.remove).not.toHaveBeenCalled();
  await click(button('Remove and revoke its keys'));
  expect(principals.remove).toHaveBeenCalledWith('f'.repeat(64), uuid('1'));
  expect(rows().map(row => row[0])).toEqual([expect.stringMatching(/^Report robot/)]);
});

it('drops a key shown once the list read again no longer holds it (Req 14.8)', async () => {
  const { button, click, labelled, principals, root, state } = await hosted();
  await click(labelled('New key for Report robot'));
  await click(button('Issue key'));
  expect((labelled('Key') as HTMLInputElement).value).toBe(NEW_KEY);
  // Another administrator revoked it meanwhile: a key not listed is not in force, and is not shown as one.
  state.list = listed('h', IMPORTER, READER);
  await click(button('Reload service principals'));
  expect(principals.list).toHaveBeenCalledTimes(2);
  expect(root.querySelector('.law-service-principals-key')).toBeNull();
});

it('changes a name, a role and access, and keeps a partial grant (Req 14.8)', async () => {
  const { button, click, fill, labelled, principals, root } = await hosted();
  await click(labelled('Change Report robot'));
  expect(root.querySelector('.law-service-principals-form h3')?.textContent).toBe('Change Report robot');
  expect(labelled('Key lifetime')).toBeNull();
  const shop = labelled('Access to shop') as HTMLSelectElement;
  expect(shop.value).toBe('partial');
  expect([...shop.options].map(option => option.textContent)).toEqual(
    ['No access', 'Read', 'Read and change', 'Part of the model, as the platform operator set it']);
  await fill('Name', 'Report robot 2');
  await fill('Role', 'analyst');
  await fill('Access to legacy', 'read');
  await click(button('Save service principal'));
  expect(principals.update).toHaveBeenCalledWith('a'.repeat(64), uuid('2'), {
    name: 'Report robot 2', role: 'analyst', grants: [
      { modelId: 'legacy', readRoles: all, writeRoles: [] },
      { modelId: 'shop', readRoles: all, writeRoles: ['model', 'views'] },
    ],
  });
  expect(root.querySelector('.law-service-principals-form')).toBeNull();
});

it('reloads a list changed elsewhere beside the refusal, and shows other refusals as they are (Req 14.8)', async () => {
  const { button, click, labelled, principals, root, rows, session, state } = await hosted();
  await click(labelled('Change Nightly import'));
  // Someone else removed it meanwhile: the platform refuses the stale revision and the list is read again.
  principals.update.mockImplementationOnce(async () => {
    state.list = listed('g', READER);
    throw refusal(412, 'service_principals_changed', 'The service principals changed. Reload the list and retry.');
  });
  await click(button('Save service principal'));
  expect(principals.list).toHaveBeenCalledTimes(2);
  expect(session.actionError).toBe('The service principals changed. Reload the list and retry.');
  expect(rows().map(row => row[0])).toEqual([expect.stringMatching(/^Report robot/)]);
  expect(root.querySelector('.law-service-principals-form')).toBeNull();

  // A refusal that is not about the revision leaves the list as it is.
  principals.issueKey.mockRejectedValueOnce(refusal(409, 'key_limit', 'A service principal has at most two keys in force. Revoke one first.'));
  await click(labelled('New key for Report robot'));
  await click(button('Issue key'));
  expect(session.actionError).toBe('A service principal has at most two keys in force. Revoke one first.');
  expect(principals.list).toHaveBeenCalledTimes(2);
  expect(root.querySelector('.law-service-principals-key')).toBeNull();
});
