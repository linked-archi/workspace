import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import AdminScreen from '../src/features/admin/AdminScreen.vue';
import { createTranslator } from '../src/i18n';
import type {
  CreatedInvitation, MemberDirectory, MemberInvitation, MemberModel, MemberSettings, WorkspaceMember, WorkspaceRole,
} from '../src/sources/workspace-members';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

const SHOP: MemberModel = { id: 'shop', editingEnabled: true, requireGraphGrants: false };
const member = (digit: string, email: string, role: WorkspaceRole, self = false): WorkspaceMember => ({
  id: 'oidc-' + digit.repeat(64), issuer: 'https://identity.example.test', subject: 'account-' + digit, email, self, role, grants: [],
});
const ADMIN = member('1', 'admin@example.test', 'administrator', true);
const CURATOR: WorkspaceMember = { ...member('2', 'curator@example.test', 'curator'), name: 'Robin Example' };
const INVITED = '0f8fad5b-d9cb-469f-a165-70867728950e';

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** Administration for a hosted session, with the members and invitations that the platform would keep. */
async function hosted(models: readonly MemberModel[] = [SHOP]) {
  const source = createStubSource();
  const state: { revision: number; members: WorkspaceMember[]; invitations: MemberInvitation[] } = {
    revision: 0, members: [ADMIN, CURATOR], invitations: [],
  };
  const list = (): MemberDirectory => ({
    revision: String(state.revision).padStart(64, '0'), models: [...models], members: [...state.members], invitations: [...state.invitations],
  });
  const changed = () => {
    state.revision++;
    return list();
  };
  const members = {
    list: vi.fn(async () => list()),
    add: vi.fn(async (_revision: string, subject: string, settings: MemberSettings) => {
      state.members.push({ ...member('3', 'new@example.test', settings.role), subject });
      return changed();
    }),
    update: vi.fn(async (_revision: string, id: string, settings: MemberSettings) => {
      state.members = state.members.map(item => item.id === id ? { ...item, ...settings } : item);
      return changed();
    }),
    remove: vi.fn(async (_revision: string, id: string) => {
      state.members = state.members.filter(item => item.id !== id);
      return changed();
    }),
    invite: vi.fn(async (_revision: string, email: string, settings: MemberSettings) => {
      const invited = { id: INVITED, email, createdAt: '2026-12-28T10:00:00Z', expiresAt: '2027-01-04T10:00:00Z', ...settings };
      state.invitations.push(invited);
      const invitation: CreatedInvitation = {
        id: INVITED, email, expiresAt: invited.expiresAt, link: 'https://platform.example.test/invitations/' + 'T'.repeat(43),
      };
      return { directory: changed(), invitation };
    }),
    revokeInvitation: vi.fn(async (_revision: string, id: string) => {
      state.invitations = state.invitations.filter(item => item.id !== id);
      return changed();
    }),
  };
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({
    ...source, capabilities: async () => ({ ...await source.capabilities(), administer: true, manageMembers: true }),
    open: async ref => {
      const model = await source.open(ref);
      const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
      return { ...model, platform: { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, members,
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
  const button = (name: string) => [...root.querySelectorAll('button')].filter(item => item.textContent?.trim() === name);
  const labelled = (label: string) => root.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const click = async (target: HTMLElement | null | undefined) => {
    expect(target).toBeTruthy();
    target!.click();
    await settle();
  };
  const press = async (name: string) => {
    // One button of each name, so that a person and a script know which one is meant.
    expect(button(name)).toHaveLength(1);
    await click(button(name)[0]);
  };
  const fill = async (label: string, value: string) => {
    const field = labelled(label) as HTMLInputElement | HTMLSelectElement;
    field.value = value;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
    await nextTick();
  };
  const formTitle = () => root.querySelector('.law-members-form h3')?.textContent?.trim();
  return { button, click, fill, formTitle, labelled, members, press, root };
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

it('shows a member by name above the address, and a member without a name by the address alone (Req 14.4)', async () => {
  const { root } = await hosted();
  const accounts = [...root.querySelectorAll('.law-members table tbody tr > th[scope=row]')]
    .map(cell => [...cell.querySelectorAll('.law-members-name, .law-members-email')].map(part => part.textContent));
  expect(accounts.slice(0, 2)).toEqual([['admin@example.test'], ['Robin Example', 'curator@example.test']]);
});

it('keeps its buttons above the lists, also while a form is open (Req 14.4)', async () => {
  const { button, click, formTitle, labelled, press, root } = await hosted();
  const actions = ['Invite by e-mail', 'Add member', 'Reload members'];
  const inSight = () => {
    for (const name of actions) {
      expect(button(name)).toHaveLength(1);
      expect(button(name)[0]!.disabled).toBe(false);
      for (const table of root.querySelectorAll('.law-members table'))
        expect(button(name)[0]!.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  };
  inSight();
  await click(labelled('Change curator@example.test'));
  expect(formTitle()).toBe('Change curator@example.test');
  inSight();
  // The form stands between the buttons and the list, and its own button is the one to press next.
  const form = root.querySelector('.law-members-form')!;
  expect(form.previousElementSibling).toBe(button('Invite by e-mail')[0]!.parentElement);
  expect(form.compareDocumentPosition(root.querySelector('.law-members table')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect([...root.querySelectorAll('.law-members .law-primary')].map(item => item.textContent?.trim())).toEqual(['Save member']);
  // Another form takes its place, without closing it first.
  await press('Invite by e-mail');
  expect(formTitle()).toBe('Invite by e-mail');
  inSight();
  await press('Add member');
  expect(formTitle()).toBe('Add member');
  inSight();
});

it('moves the focus into the form that opens, and back to its button when it closes (Req 15.1)', async () => {
  const { button, click, fill, labelled, members, press, root } = await hosted();
  const change = labelled('Change curator@example.test');
  await click(change);
  expect(document.activeElement).toBe(labelled('Role'));
  // The form has a name, which is read out when the focus enters it.
  const form = root.querySelector('.law-members-form')!;
  expect(root.querySelector(`[id="${form.getAttribute('aria-labelledby')}"]`)?.textContent).toBe('Change curator@example.test');
  await press('Cancel');
  expect(root.querySelector('.law-members-form')).toBeNull();
  expect(document.activeElement).toBe(change);

  await click(change);
  await fill('Role', 'editor');
  await press('Save member');
  expect(members.update).toHaveBeenCalledWith('0'.repeat(64), CURATOR.id, { role: 'editor', grants: [] });
  expect(document.activeElement).toBe(labelled('Change curator@example.test'));

  await press('Add member');
  expect(document.activeElement).toBe(labelled('Account subject'));
  await fill('Account subject', 'account-3');
  await press('Add to workspace');
  expect(members.add).toHaveBeenCalledWith(expect.any(String), 'account-3', { role: 'viewer', grants: [] });
  expect(document.activeElement).toBe(button('Add member')[0]);
});

it('keeps what was typed when the button of the open form is pressed again (Req 14.4)', async () => {
  const { click, fill, labelled, press } = await hosted();
  await press('Invite by e-mail');
  await fill('E-mail address', 'invited@example.test');
  await fill('Role', 'editor');
  (document.activeElement as HTMLElement).blur();
  await press('Invite by e-mail');
  expect((labelled('E-mail address') as HTMLInputElement).value).toBe('invited@example.test');
  expect((labelled('Role') as HTMLSelectElement).value).toBe('editor');
  expect(document.activeElement).toBe(labelled('E-mail address'));
  // Another form starts from what it is for, and so does this one afterwards.
  await click(labelled('Change curator@example.test'));
  expect((labelled('Role') as HTMLSelectElement).value).toBe('curator');
  await press('Invite by e-mail');
  expect((labelled('E-mail address') as HTMLInputElement).value).toBe('');
  expect((labelled('Role') as HTMLSelectElement).value).toBe('viewer');
});

it('gives the link of a new invitation the focus, and drops it once the invitation is revoked (Req 14.4)', async () => {
  const { button, click, fill, labelled, members, press, root } = await hosted();
  const invite = async () => {
    await press('Invite by e-mail');
    await fill('E-mail address', 'invited@example.test');
    await press('Create invitation link');
  };
  await invite();
  const link = labelled('Invitation link') as HTMLInputElement;
  expect(link.value).toMatch(/\/invitations\/T{43}$/);
  expect(document.activeElement).toBe(link);
  expect(root.querySelector('.law-members-link')!.previousElementSibling).toBe(button('Invite by e-mail')[0]!.parentElement);
  // The link is shown only now, so the list that is read again leaves it.
  await press('Reload members');
  expect(members.list).toHaveBeenCalledTimes(2);
  expect(labelled('Invitation link')).toBe(link);
  await press('Done');
  expect(labelled('Invitation link')).toBeNull();
  expect(document.activeElement).toBe(button('Invite by e-mail')[0]);

  await click(labelled('Revoke the invitation for invited@example.test'));
  await press('Revoke invitation');
  await invite();
  expect(labelled('Invitation link')).toBeTruthy();
  await click(labelled('Revoke the invitation for invited@example.test'));
  expect(labelled('Invitation link')).toBeTruthy();
  await press('Revoke invitation');
  expect(members.revokeInvitation).toHaveBeenCalledTimes(2);
  // The link no longer works, so it is not offered to copy.
  expect(labelled('Invitation link')).toBeNull();
});

it('leaves an open form as it is while a row asks to confirm (Req 14.4)', async () => {
  const { click, fill, formTitle, labelled, members, press } = await hosted();
  await press('Invite by e-mail');
  await fill('E-mail address', 'invited@example.test');
  await click(labelled('Remove curator@example.test'));
  expect(formTitle()).toBe('Invite by e-mail');
  expect((labelled('E-mail address') as HTMLInputElement).value).toBe('invited@example.test');
  await press('Remove member');
  expect(members.remove).toHaveBeenCalledWith('0'.repeat(64), CURATOR.id);
  expect(labelled('Remove curator@example.test')).toBeNull();
  expect((labelled('E-mail address') as HTMLInputElement).value).toBe('invited@example.test');

  // The form of a member who is removed goes with the row.
  await click(labelled('Change admin@example.test'));
  await click(labelled('Remove admin@example.test'));
  expect(formTitle()).toBe('Change admin@example.test');
  await press('Remove member');
  expect(formTitle()).toBeUndefined();
});

it('gives access to every model with one choice, as the role allows (Req 14.4)', async () => {
  const { fill, labelled, members, press, root } = await hosted([SHOP, { ...SHOP, id: 'billing' }]);
  const all = () => root.querySelector<HTMLInputElement>('.law-members-all input')!;
  const level = (model: string) => labelled(`Access to ${model}`) as HTMLSelectElement;
  await press('Add member');
  await fill('Account subject', 'account-3');
  await fill('Access to shop', 'none');
  all().click();
  await settle();
  // The choice of each model shows what it gives, and cannot be changed beside it.
  expect([level('shop').value, level('billing').value, level('shop').disabled]).toEqual(['read', 'read', true]);
  await fill('Role', 'editor');
  expect([level('shop').value, level('billing').value]).toEqual(['change', 'change']);
  // Without it, each model has its own choice again.
  all().click();
  await settle();
  expect([level('shop').value, level('billing').value, level('shop').disabled]).toEqual(['none', 'default', false]);
  all().click();
  await settle();
  await press('Add to workspace');
  const whole = ['model', 'semantic', 'views', 'provenance'];
  expect(members.add).toHaveBeenCalledWith(expect.any(String), 'account-3', { role: 'editor', grants: [
    { modelId: 'shop', readRoles: whole, writeRoles: whole }, { modelId: 'billing', readRoles: whole, writeRoles: whole },
  ] });
  // The next form does not begin with it.
  await press('Add member');
  expect(all().checked).toBe(false);
});

it('offers no choice for all models while the workspace has one', async () => {
  const { press, root } = await hosted();
  await press('Add member');
  expect(root.querySelector('.law-members-all')).toBeNull();
});
