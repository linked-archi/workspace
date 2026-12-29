import { createPinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig, type WorkspaceConfig } from '../src/config';
import AdminScreen from '../src/features/admin/AdminScreen.vue';
import { createTranslator } from '../src/i18n';
import { NewModelError, makeEmptyModel, readNewModel, type NewModelDraft, type NewModelProblem } from '../src/model/new-model';
import type { PublishedSet, PublishedSetList } from '../src/sources/metamodel-sets';
import type { PlatformFinding } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import type { NewModelRequest, WorkspaceModel } from '../src/sources/workspace-models';
import { useSessionStore } from '../src/stores/session';

// tests/new-model.test.ts covers reading and making a model with the kernel. Here both give a prepared answer.
vi.mock('../src/model/new-model', async original => ({
  ...await original<typeof import('../src/model/new-model')>(), readNewModel: vi.fn(), makeEmptyModel: vi.fn(),
}));

const SET: PublishedSet = {
  id: 'a'.repeat(64), sha256: 'b'.repeat(64), namespace: 'https://platform.example.test/meta/acme/operations/1.0.0/', revision: 3,
  publishedAt: '2026-12-11T09:00:00Z', documents: [{ iri: 'https://platform.example.test/meta/acme/operations/1.0.0/metamodel', sha256: 'd'.repeat(64) }],
  metamodels: [{ iri: 'https://platform.example.test/meta/acme/operations/1.0.0/metamodel#Operations', name: 'Operations', version: '1.0.0' }],
};
const draft = (fields: Partial<NewModelDraft> = {}): NewModelDraft => ({
  trig: '# the model\n', iri: 'https://example.test/payments/model', label: 'Payments platform', languages: ['ArchiMate 4.0'],
  elements: 12, relationships: 7, diagrams: 2, completed: { added: 0, removed: 0 },
  describe: vi.fn((findings: readonly PlatformFinding[]) =>
    findings.map(({ severity = '', message, focusNode }) => ({ severity, contact: false, message, about: focusNode }))),
  close: vi.fn(), ...fields,
});

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** Administration for a hosted session whose platform lists `models`. The model `orders` is open. */
async function hosted({ add = true, manageMembers = true, models = [], known = ['orders'], sets, config = {} }: {
  add?: boolean; manageMembers?: boolean; models?: readonly WorkspaceModel[]; known?: readonly string[];
  sets?: PublishedSetList; config?: Partial<WorkspaceConfig>;
} = {}) {
  const source = createStubSource();
  const state = { add, models: [{ id: 'orders', iri: 'https://example.test/orders/model', label: 'Stored name' }, ...models], known: [...known] };
  const register = {
    list: vi.fn(async () => ({ workspaceId: 'architecture', add: state.add, models: [...state.models] })),
    assets: vi.fn(async () => ({ kind: 'bundled' as const, fetch: async () => null })),
    add: vi.fn(async ({ id }: NewModelRequest) => {
      const model = { id, iri: 'https://example.test/payments/model', label: 'Payments platform' };
      state.models.push(model);
      state.known.push(id);
      return { model, created: true };
    }),
  };
  const members = {
    list: vi.fn(async () => ({
      revision: '0'.repeat(64), members: [], invitations: [],
      // An added model can be edited at once. An operator imported these two, and editing is off then.
      models: state.known.map(id => ({ id, editingEnabled: !['billing', 'hidden'].includes(id), requireGraphGrants: false })),
    })),
    add: vi.fn(), update: vi.fn(), remove: vi.fn(), invite: vi.fn(), revokeInvitation: vi.fn(),
  };
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({
    ...source, capabilities: async () => ({ ...await source.capabilities(), administer: true, ...(manageMembers ? { manageMembers } : {}),
      ...(sets ? { metamodelSets: { publish: false, adopt: false } } : {}) }),
    open: async ref => {
      const model = await source.open(ref);
      const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
      return { ...model, platform: { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, members, models: register,
        ...(sets ? { metamodelSets: { list: async () => sets } as never } : {}),
        branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() } };
    },
  });
  mounted = createApp(AdminScreen);
  mounted.use(pinia);
  mounted.provide(WorkspaceKey, {
    config: resolveConfig({ locale: 'en', modelAddress: ({ id }) => `https://platform.example.test/models/${id}`, ...config }, {}),
    t: createTranslator('en'), emit: () => {},
  });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const panel = () => root.querySelector<HTMLElement>('.law-models-admin');
  const button = (name: string) => [...panel()!.querySelectorAll('button')].find(item => item.textContent?.trim() === name);
  const press = async (name: string) => {
    expect(button(name), name).toBeTruthy();
    button(name)!.click();
    await settle();
  };
  const field = (label: string) => [...panel()!.querySelectorAll('label')]
    .find(item => item.textContent!.trim().startsWith(label))!.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')!;
  const fill = async (label: string, value: string) => {
    const target = field(label);
    target.value = value;
    target.dispatchEvent(new Event(target instanceof HTMLSelectElement ? 'change' : 'input'));
    await nextTick();
  };
  const pick = async (label: string) => {
    field(label).click();
    await nextTick();
  };
  const choose = async (name = 'payments.ttl') => {
    const input = field('Model file');
    Object.defineProperty(input, 'files', { configurable: true, value: name ? [{ name, text: async () => `# ${name}` }] : [] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const alert = () => panel()!.querySelector('form .law-alert')?.textContent?.replace(/\s+/g, ' ').trim();
  const rows = () => [...panel()!.querySelectorAll('tbody tr')].map(row =>
    [...row.children].map(cell => [...cell.childNodes].filter(part => part.nodeType !== Node.COMMENT_NODE).map(part => part.textContent!.trim()).filter(Boolean).join(' ')));
  return { alert, button, choose, field, fill, members, panel, pick, press, register, rows, session, state };
}

beforeEach(() => {
  vi.mocked(readNewModel).mockReset().mockImplementation(async () => draft());
  vi.mocked(makeEmptyModel).mockReset().mockImplementation(async ({ label }) => draft({ label, elements: 0, relationships: 0, diagrams: 1 }));
});
afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

it('lists the workspace\'s models for an administrator, with the ones that this account cannot open (Req 14.10)', async () => {
  const { panel, rows, session } = await hosted({
    models: [{ id: 'billing', iri: 'https://example.test/billing/model', label: 'Billing' }], known: ['orders', 'billing', 'hidden'],
  });
  const open = session.openModel!.label;
  expect(rows()).toHaveLength(3);
  expect(rows()).toEqual(expect.arrayContaining([
    ['Billing billing', 'Off, until the platform operator turns it on'],
    // The open model has the name that it has now, which can be newer than the platform's.
    [expect.stringMatching(new RegExp(`^${open}.* orders$`)), 'On'],
    ['hidden This account has no access to it.', 'Off, until the platform operator turns it on'],
  ]));
  expect([...panel()!.querySelectorAll('tbody a')].map(link => link.getAttribute('href'))).toEqual(['https://platform.example.test/models/billing']);
});

it('shows nothing of it to an account that does not manage the members', async () => {
  const { panel, register } = await hosted({ manageMembers: false });
  expect(panel()).toBeNull();
  expect(register.list).not.toHaveBeenCalled();
});

it('offers no form when the installation adds no models', async () => {
  const { button, panel } = await hosted({ add: false });
  expect(button('Add model')).toBeUndefined();
  expect(button('Reload models')).toBeTruthy();
  expect(panel()!.textContent).toContain('This installation adds no models from this screen.');
});

it('says why the list could not be read, and reads it again', async () => {
  const { button, panel, press, register, rows } = await hosted();
  register.list.mockRejectedValueOnce(new Error('The model store is not available.'));
  await press('Reload models');
  expect(panel()!.querySelector('[role="alert"]')!.textContent).toContain('The model store is not available.');
  expect(button('Add model')).toBeUndefined();
  await press('Reload models');
  expect(panel()!.querySelector('[role="alert"]')).toBeNull();
  expect(rows()).toHaveLength(1);
});

it('adds the model of a file, after showing what the file has', async () => {
  const read = draft({ completed: { added: 14, removed: 3 } });
  vi.mocked(readNewModel).mockResolvedValue(read);
  const { button, choose, field, members, panel, press, register, rows } = await hosted();
  await press('Add model');
  expect(document.activeElement).toBe(field('From a file'));
  expect(button('Add to workspace')!.disabled).toBe(true);

  await choose();
  expect(vi.mocked(readNewModel).mock.calls[0]!.slice(0, 2)).toEqual(['# payments.ttl', 'payments.ttl']);
  const found = panel()!.querySelector('.law-models-found')!.textContent;
  for (const text of ['Payments platform', 'ArchiMate 4.0', 'Elements: 12 · Relationships: 7 · Diagrams: 2', '14 statements added, 3 removed.'])
    expect(found).toContain(text);
  expect(field('Identifier').value).toBe('payments-platform');
  // Nothing is sent before the form is.
  expect(register.add).not.toHaveBeenCalled();
  expect(members.list).toHaveBeenCalledTimes(1);

  await press('Add to workspace');
  expect(register.add).toHaveBeenCalledExactlyOnceWith({ id: 'payments-platform', rdf: read.trig, access: 'members' });
  expect(panel()!.querySelector('form')).toBeNull();
  expect(panel()!.textContent).toContain('Payments platform is in this workspace now.');
  const link = [...panel()!.querySelectorAll('a')].find(item => item.textContent === 'Open Payments platform')!;
  expect(link.href).toBe('https://platform.example.test/models/payments-platform');
  expect(document.activeElement).toBe(button('Add model'));
  expect(read.close).toHaveBeenCalled();
  // The table and the members' forms have the new model without reloading the page.
  expect(rows()).toContainEqual(['Payments platform payments-platform', 'On']);
  expect(members.list).toHaveBeenCalledTimes(2);
});

it('proposes a free identifier, and keeps one that was typed', async () => {
  const { choose, field, fill, pick, press } = await hosted({ known: ['orders', 'payments-platform'] });
  await press('Add model');
  await choose();
  // The other model is one that this account cannot open.
  expect(field('Identifier').value).toBe('payments-platform-2');
  await fill('Identifier', 'payments');
  await choose('another.ttl');
  expect(field('Identifier').value).toBe('payments');
  // An emptied field follows the name again.
  await fill('Identifier', '');
  await pick('Empty model');
  await fill('Name', 'Zahlungen für Kunden');
  expect(field('Identifier').value).toBe('zahlungen-fur-kunden');
});

it('says that the workspace has a model with the same address, and still adds this one', async () => {
  const { button, choose, panel, press } = await hosted({ models: [{ id: 'copy', iri: 'https://example.test/payments/model' }] });
  await press('Add model');
  await choose();
  expect(panel()!.textContent).toContain('This workspace has a model with the same address already, as copy.');
  expect(button('Add to workspace')!.disabled).toBe(false);
});

it.each<[NewModelProblem, string]>([
  [{ kind: 'blank-nodes', count: 4 }, 'without an address (blank nodes): 4.'],
  [{ kind: 'language', iris: ['https://example.test/other#Language'] }, 'does not have: https://example.test/other#Language. The workspace has: ArchiMate'],
  [{ kind: 'several-sets', iris: ['https://example.test/a', 'https://example.test/b'] }, 'https://example.test/a, https://example.test/b'],
  [{ kind: 'too-large' }, 'up to 32 MiB'],
  [{ kind: 'unreadable', reason: 'Line 3 is <b>not</b> Turtle.' }, 'This model could not be read. Line 3 is <b>not</b> Turtle.'],
])('says why a file cannot be added: $kind', async (problem, text) => {
  vi.mocked(readNewModel).mockRejectedValue(new NewModelError(problem));
  const { alert, button, choose, panel, pick, press } = await hosted();
  await press('Add model');
  await choose();
  expect(alert()).toContain(text);
  expect(panel()!.querySelector('b')).toBeNull();
  expect(button('Add to workspace')!.disabled).toBe(true);
  // The problem is the file's. It is not shown for an empty model, and another file starts without it.
  await pick('Empty model');
  expect(alert()).toBeUndefined();
  await pick('From a file');
  expect(alert()).toContain(text);
  vi.mocked(readNewModel).mockResolvedValue(draft());
  await choose('another.ttl');
  expect(alert()).toBeUndefined();
  expect(button('Add to workspace')!.disabled).toBe(false);
});

it('takes the last file that was chosen, also when an earlier one is read later', async () => {
  const late = draft({ label: 'Late' });
  let finish = (_: NewModelDraft) => {};
  vi.mocked(readNewModel).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { choose, panel, press } = await hosted();
  await press('Add model');
  await choose('late.ttl');
  expect(panel()!.textContent).toContain('Reading the file…');
  await choose('payments.ttl');
  finish(late);
  await settle();
  expect(panel()!.querySelector('.law-models-found')!.textContent).toContain('Payments platform');
  expect(late.close).toHaveBeenCalled();
  expect(panel()!.textContent).not.toContain('Reading the file…');
});

it('makes an empty model in a language of the workspace, for this account only', async () => {
  const { button, field, fill, panel, pick, press, register } = await hosted({
    sets: { publish: false, check: false, namespace: 'https://platform.example.test/meta/acme/', sets: [SET] } as PublishedSetList,
  });
  await press('Add model');
  await pick('Empty model');
  expect(panel()!.querySelector<HTMLElement>('input[type="file"]')!.closest('label')!.style.display).toBe('none');
  expect([...(field('Language') as HTMLSelectElement).options].at(-1)!.textContent!.trim()).toBe('Operations (published set, revision 3)');
  expect(field('Address of its contents').value).toBe('https://platform.example.test/models/');
  expect(button('Add to workspace')!.disabled).toBe(true);
  await fill('Name', '  Payments platform ');
  await fill('Language', SET.metamodels[0]!.iri);
  await fill('Address of its contents', 'https://example.test/models/?draft');
  expect(panel()!.textContent).toContain('Enter a web address without a question mark');
  expect(button('Add to workspace')!.disabled).toBe(true);
  await fill('Address of its contents', 'https://example.test/models/');
  await pick('Only this account');
  vi.mocked(makeEmptyModel).mockImplementation(async ({ label, language }) => draft({ label, set: language.set }));
  await press('Add to workspace');
  expect(vi.mocked(makeEmptyModel).mock.calls[0]![0]).toMatchObject({
    label: 'Payments platform', base: 'https://example.test/models/', language: { set: SET },
  });
  expect(register.add).toHaveBeenCalledExactlyOnceWith({
    id: 'payments-platform', rdf: '# the model\n', access: 'self', set: { id: SET.id, sha256: SET.sha256 },
  });
});

it('sends the same empty model again when the answer was lost, and another one for other entries', async () => {
  let made = 0;
  vi.mocked(makeEmptyModel).mockImplementation(async ({ label }) => draft({ label, trig: `# model ${++made}\n` }));
  const { alert, fill, panel, pick, press, register } = await hosted();
  register.add.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await press('Add model');
  await pick('Empty model');
  await fill('Name', 'Payments');
  await press('Add to workspace');
  expect(alert()).toContain('a model that was added is not added twice');
  await press('Add to workspace');
  await fill('Name', 'Payments two');
  await press('Add to workspace');
  expect(register.add.mock.calls.map(([request]) => request.rdf)).toEqual(['# model 1\n', '# model 1\n', '# model 2\n']);
  expect(panel()!.querySelector('form')).toBeNull();
});

it('shows why the platform refused a model, and keeps the form', async () => {
  const { alert, button, choose, field, panel, press, register } = await hosted();
  register.add.mockRejectedValueOnce(Object.assign(new Error('The model breaks a rule of its metamodel.'), {
    status: 422, code: 'validation_failed', findings: [{ severity: 'Violation', message: 'A name is <i>missing</i>.', focusNode: 'https://example.test/payments/a' }],
  }));
  await press('Add model');
  await choose();
  await press('Add to workspace');
  expect(alert()).toContain('The model was not added. The model breaks a rule of its metamodel.');
  expect(panel()!.querySelector('.law-models-findings')!.textContent!.replace(/\s+/g, ' ').trim())
    .toBe('Violation · https://example.test/payments/a · A name is <i>missing</i>.');
  expect(field('Identifier').value).toBe('payments-platform');
  // A refusal changes nothing on the platform, so the list is not read again.
  expect(register.list).toHaveBeenCalledTimes(1);
  // The findings are about this file.
  await choose('another.ttl');
  expect(alert()).toBeUndefined();
  expect(button('Add to workspace')!.disabled).toBe(false);
});

it('starts from an empty form after it was closed, and gives the focus back', async () => {
  const read = draft();
  vi.mocked(readNewModel).mockResolvedValue(read);
  const { button, choose, field, panel, press } = await hosted();
  await press('Add model');
  await choose();
  await press('Cancel');
  expect(read.close).toHaveBeenCalled();
  expect(document.activeElement).toBe(button('Add model'));
  await press('Add model');
  expect(field('Identifier').value).toBe('');
  expect(panel()!.querySelector('.law-models-found')).toBeNull();
});
