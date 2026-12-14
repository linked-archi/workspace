import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPinia } from 'pinia';
import { createApp, nextTick, type App, type Component } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import AdminScreen from '../src/features/admin/AdminScreen.vue';
import MetamodelSetsPanel from '../src/features/admin/MetamodelSetsPanel.vue';
import { createTranslator } from '../src/i18n';
import type { PublishedSet, PublishedSetList, SetDocument } from '../src/sources/metamodel-sets';
import type { ModelRef, OpenModel } from '../src/sources/model-source';
import type { MemberDirectory } from '../src/sources/workspace-members';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

// The documents an authoring tool generated for one extension, under this workspace's address on a platform.
const WORKSPACE = 'https://platform.qualification.example.org/meta/acme/architecture/';
const BASE = `${WORKSPACE}operations/1.0.0/`;
const folder = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/metamodel-set');
const generated = readdirSync(folder).sort().map(name => ({ name, text: readFileSync(join(folder, name), 'utf8') }));
const picked = (name: string, text: string) => {
  const bytes = new TextEncoder().encode(text);
  return { name, size: bytes.length, arrayBuffer: vi.fn(async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) };
};
const files = () => generated.map(({ name, text }) => picked(name, text));

const set = (digit: string, namespace: string, name: string, over: Partial<PublishedSet> = {}): PublishedSet => ({
  id: digit.repeat(64), sha256: 'f'.repeat(64), namespace, publishedAt: '2026-12-11T09:00:00Z',
  documents: ['onto', 'shapes', 'metamodel'].map(part => ({ iri: `${namespace}${part}#`, sha256: 'e'.repeat(64) })),
  metamodels: [{ iri: `${namespace}metamodel#M`, name, version: '1.0' }], ...over,
});
const PINNED = set('1', `${WORKSPACE}risk/2.0/`, 'Risk Metamodel');
const OTHER = set('2', `${WORKSPACE}cost/1.0/`, 'Cost Metamodel', {
  metamodels: [{ iri: `${WORKSPACE}cost/1.0/metamodel#A`, name: 'Cost Metamodel', version: '' },
    { iri: `${WORKSPACE}cost/1.0/metamodel#B`, name: 'Budget Metamodel', version: '3.1' }],
});
const STORED = set('3', BASE, 'Service operations Metamodel');
const refusal = (status: number, code: string, message = 'Refused.') => Object.assign(new Error(message), { status, code });

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

// The pin of a model that has adopted no set, and the members of its workspace.
const BUNDLED = { id: 'la-gram-bundled', sha256: '0'.repeat(64) };
const DIRECTORY: MemberDirectory = { revision: 'a'.repeat(64), models: [], members: [{
  id: 'oidc-' + '1'.repeat(64), issuer: 'https://identity.example.test', subject: 'admin', self: true, role: 'administrator', grants: [],
}] };

/**
 * A hosted session over the stub model, with the sets the platform would keep for its workspace. `adoptable`:
 * the model is on the bundled assets and the account may edit it, so that it can take a set. `behind`: the
 * open version is no longer the head of its branch. `members`: the account manages the workspace's members.
 */
async function hosted(access: { publish: boolean; adopt?: boolean } | undefined, component: Component = MetamodelSetsPanel,
  listed = [PINNED, OTHER], setup: { adoptable?: boolean; behind?: boolean; members?: boolean } = {}) {
  const source = createStubSource();
  const state: { list: PublishedSetList | Error } = { list: { publish: !!access?.publish, namespace: WORKSPACE, sets: listed } };
  const sets = {
    list: vi.fn(async () => {
      if (state.list instanceof Error) throw state.list;
      return state.list;
    }),
    publish: vi.fn(async (_documents: readonly SetDocument[]): Promise<{ set: PublishedSet; created: boolean }> => {
      state.list = { publish: true, namespace: WORKSPACE, sets: [...listed, STORED] };
      return { set: STORED, created: true };
    }),
  };
  // As the platform source does, each reading of the account's access is a new record.
  const granted: { publish: boolean; adopt: boolean } | undefined = access && { publish: access.publish, adopt: access.adopt ?? false };
  const capabilities = vi.fn(async () => ({
    ...await source.capabilities(), ...(setup.adoptable ? { write: 'propose' as const } : {}),
    ...(setup.members ? { administer: true, manageMembers: true } : {}), ...(granted ? { metamodelSets: { ...granted } } : {}),
  }));
  const members = { list: vi.fn(async () => DIRECTORY), add: vi.fn(), update: vi.fn(), remove: vi.fn(), invite: vi.fn(), revokeInvitation: vi.fn() };
  let opened: ModelRef | undefined;
  // The branch as the platform source opens it: as it is published, or as the draft that adopts a set.
  const open = vi.fn(async (ref: ModelRef, adoption?: PublishedSet): Promise<OpenModel> => {
    opened = ref;
    const model = await source.open(ref);
    const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: setup.behind ? 'newer' : model.base.id };
    return { ...model, platform: {
      branch, assetBundle: setup.adoptable ? BUNDLED : { id: PINNED.id, sha256: '0'.repeat(64) }, metamodelSets: sets,
      ...(adoption ? { adoption: { id: adoption.id, sha256: adoption.sha256 } } : {}),
      ...(setup.adoptable && !adoption ? { adoptMetamodelSet: adopt } : {}),
      ...(setup.members ? { members } : {}),
      branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() } };
  });
  const adopt = vi.fn(async (chosen: PublishedSet): Promise<OpenModel> => open(opened!, chosen));
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  stop = () => session.stop();
  await session.start({ ...source, capabilities, open: ref => open(ref) });
  mounted = createApp(component);
  mounted.use(pinia);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const button = (name: string) => [...root.querySelectorAll('button')].find(item => item.textContent?.trim() === name);
  const pick = async (...chosen: ReturnType<typeof picked>[]) => {
    const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: chosen });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const confirm = async (checked = true) => {
    const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    box.checked = checked;
    box.dispatchEvent(new Event('change'));
    await nextTick();
  };
  const said = () => ({
    status: [...root.querySelectorAll('[role=status]')].map(item => item.textContent?.trim()),
    alert: [...root.querySelectorAll('[role=alert]')].map(item => item.textContent?.replace(/\s+/g, ' ').trim()),
  });
  const rows = (table = 0) => [...root.querySelectorAll('table')[table]?.querySelectorAll('tbody tr') ?? []]
    .map(row => [...row.children].map(cell => cell.textContent?.replace(/\s+/g, ' ').trim()));
  const headings = () => [...root.querySelectorAll('table')[0]?.querySelectorAll('thead th') ?? []].map(cell => cell.textContent?.trim());
  return { adopt, button, capabilities, confirm, headings, members, open, pick, root, rows, said, session, sets, state };
}

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

it('lists the workspace\'s sets and marks the one the open version uses (Req 14.5)', async () => {
  const { button, root, rows, said, session, sets, state } = await hosted({ publish: false });
  expect(root.querySelector('h2')!.textContent).toBe('Metamodel sets');
  // The section is a region named by its heading.
  expect(root.querySelector('section')!.getAttribute('aria-labelledby')).toBe(root.querySelector('h2')!.id);
  expect(sets.list).toHaveBeenCalledOnce();
  const date = new Date('2026-12-11T09:00:00Z').toLocaleString('en');
  expect(rows()).toEqual([
    [`Risk Metamodel, version 1.0 ${PINNED.metamodels[0]!.iri}The open version uses this set`, PINNED.namespace, '3', date],
    [`Cost Metamodel ${OTHER.metamodels[0]!.iri}Budget Metamodel, version 3.1 ${OTHER.metamodels[1]!.iri}`, OTHER.namespace, '3', date],
  ]);
  expect(root.querySelector('time')!.getAttribute('datetime')).toBe('2026-12-11T09:00:00Z');
  // An account the platform lets publish nothing reads the list and is told so.
  expect(root.querySelector('form')).toBeNull();
  expect(root.querySelector('input[type=file]')).toBeNull();
  expect(root.textContent).toContain('Publishing a set is not offered to this account on this installation.');
  expect(said()).toEqual({ status: [], alert: [] });
  // The store asks nothing of the platform for such an account either.
  expect(await session.publishMetamodelSet([{ iri: `${BASE}onto#`, name: 'onto.ttl', content: '' }])).toEqual({ outcome: 'forbidden' });
  expect(sets.publish).not.toHaveBeenCalled();

  state.list = { publish: false, sets: [] };
  button('Reload sets')!.click();
  await settle();
  expect(sets.list).toHaveBeenCalledTimes(2);
  expect(root.querySelector('table')).toBeNull();
  expect(root.textContent).toContain('This workspace has published no metamodel set.');

  state.list = new Error('offline');
  button('Reload sets')!.click();
  await settle();
  expect(said().alert).toEqual(['The metamodel sets could not be loaded.']);
  expect(root.querySelector('table')).toBeNull();
  expect(root.querySelector('form')).toBeNull();
});

it('shows what the chosen files are before anything is sent, and asks for the public reading (Req 14.5)', async () => {
  const { button, confirm, pick, root, rows, said, sets } = await hosted({ publish: true });
  expect(root.textContent).not.toContain('not offered');
  const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
  expect(input.multiple).toBe(true);
  expect(input.getAttribute('accept')).toBe('.ttl,text/turtle');
  expect(input.getAttribute('aria-label')).toBe('Turtle files');
  expect(root.querySelector(`[id="${input.getAttribute('aria-describedby')}"]`)!.textContent).toContain(`under ${WORKSPACE}, as extension/version/document`);
  expect(button('Publish')).toBeUndefined();
  expect(root.querySelector('input[type=checkbox]')).toBeNull();

  await pick(...files());
  expect(said()).toEqual({ status: [], alert: [] });
  expect([...root.querySelectorAll('.law-sets-summary > *')].map(item => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
    'Metamodels in these files', `Service operations Metamodel ${BASE}metamodel#ServiceOperations`, 'Address of the set', BASE,
  ]);
  expect(rows(1)).toEqual(['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(part => [`service-operations-${part}.ttl`, `${BASE}${part}`]));
  // The address holds no set yet.
  expect(root.textContent).not.toContain('already holds a set');
  const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  expect(root.querySelector(`[id="${box.getAttribute('aria-describedby')}"]`)!.textContent).toBe(
    'Anyone who has a document\'s address can read the document there, without signing in. A published set cannot be changed or removed on this screen.');
  expect(box.closest('label')!.textContent?.trim()).toBe('These documents may be read by anyone');
  expect(box.checked).toBe(false);
  expect(button('Publish')!.disabled).toBe(true);
  button('Publish')!.click();
  await settle();
  expect(sets.publish).not.toHaveBeenCalled();

  await confirm();
  expect(button('Publish')!.disabled).toBe(false);
  // While the list is read again nothing is sent: what is stored is not known then.
  let listed!: (list: PublishedSetList) => void;
  sets.list.mockImplementationOnce(() => new Promise<PublishedSetList>(resolve => { listed = resolve; }));
  button('Reload sets')!.click();
  await nextTick();
  expect(button('Publish')!.disabled).toBe(true);
  button('Publish')!.click();
  listed({ publish: true, namespace: WORKSPACE, sets: [PINNED, OTHER] });
  await settle();
  expect(sets.publish).not.toHaveBeenCalled();
  expect(said()).toEqual({ status: [], alert: [] });
  expect(button('Publish')!.disabled).toBe(false);
  // Another choice is another set: it is confirmed anew.
  await pick(...files().slice(0, 4), picked('service-operations-tax.ttl', generated[4]!.text + '\n# reviewed\n'));
  expect(root.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false);
  expect(button('Publish')!.disabled).toBe(true);

  button('Clear')!.click();
  await nextTick();
  expect(root.querySelector('.law-sets-summary')).toBeNull();
  expect(root.querySelector('input[type=checkbox]')).toBeNull();
  expect(root.querySelectorAll('table')).toHaveLength(1);
  expect(sets.publish).not.toHaveBeenCalled();
});

it('publishes the confirmed files as they are and shows the stored set (Req 14.5)', async () => {
  const { button, confirm, pick, root, rows, said, sets } = await hosted({ publish: true });
  await pick(...files());
  await confirm();
  button('Publish')!.click();
  await settle();

  expect(sets.publish).toHaveBeenCalledOnce();
  const sent = sets.publish.mock.calls[0]![0];
  expect(sent.map(({ iri, name, content }) => ({ iri, name, content }))).toEqual(['metamodel', 'notation', 'onto', 'shapes', 'tax'].map(part => ({
    iri: `${BASE}${part}#`, name: `service-operations-${part}.ttl`,
    content: generated.find(item => item.name === `service-operations-${part}.ttl`)!.text,
  })));
  expect(said()).toEqual({ status: [`Published at ${BASE}.`], alert: [] });
  // The list is read again, and the files are gone from the form.
  expect(sets.list).toHaveBeenCalledTimes(2);
  expect(rows().map(row => row[1])).toEqual([PINNED.namespace, OTHER.namespace, BASE]);
  expect(root.querySelectorAll('table')).toHaveLength(1);
  expect(root.querySelector('input[type=checkbox]')).toBeNull();
  expect(root.querySelector<HTMLInputElement>('input[type=file]')!.value).toBe('');
  expect((root.getRootNode() as Document).activeElement).toBe(root.querySelector('input[type=file]'));

  // The same files again: the address is known to hold a set, and the platform answers the stored one.
  sets.publish.mockImplementationOnce(async () => ({ set: STORED, created: false }));
  await pick(...files());
  expect(said().status).toEqual([]);
  expect(root.textContent).toContain('This address already holds a set. The same documents again change nothing. Different documents are refused.');
  await confirm();
  button('Publish')!.click();
  await settle();
  expect(said()).toEqual({ status: [`This set is already published at ${BASE}.`], alert: [] });
});

it('says what stands in the way and offers no publication of such files (Req 14.5)', async () => {
  const { button, pick, root, rows, said, sets } = await hosted({ publish: true });
  const [, notation, onto] = files();
  await pick(onto!, notation!, picked('notes.txt', 'text'), picked('broken.ttl', '<urn:a> <urn:b> .'));
  expect(root.querySelectorAll('[role=alert]')).toHaveLength(1);
  expect(root.querySelector('[role=alert] strong')!.textContent).toBe('These files cannot be published as they are');
  expect([...root.querySelectorAll('[role=alert] li')].map(item => item.textContent)).toEqual([
    'notes.txt: a file\'s name has letters, digits, dots, hyphens and underscores, starts with a letter or digit and ends in .ttl.',
    // The kernel's own sentence about the file's text.
    expect.stringMatching(/^broken\.ttl: .*line 1/),
    'The files declare no metamodel.',
  ]);
  // The files the kernel read are still shown with their addresses; nothing is offered to send.
  expect(rows(1).map(row => row[0])).toEqual(['service-operations-notation.ttl', 'service-operations-onto.ttl']);
  expect(button('Publish')).toBeUndefined();
  expect(root.querySelector('input[type=checkbox]')).toBeNull();
  expect(root.textContent).not.toContain('Anyone who has a document\'s address');

  // A file of another workspace's address is named with its IRI.
  const moved = picked(generated[0]!.name, generated[0]!.text.replaceAll('/meta/acme/architecture/', '/meta/acme/finance/'));
  await pick(moved);
  expect([...root.querySelectorAll('[role=alert] li')].map(item => item.textContent)).toEqual([
    `service-operations-metamodel.ttl: ${BASE.replace('architecture', 'finance')}metamodel# is not under this workspace's address.`,
  ]);
  expect(button('Publish')).toBeUndefined();

  // Files that cannot be taken off the disk are told, and nothing of them is shown.
  await pick({ ...onto!, arrayBuffer: vi.fn(async () => { throw new Error('gone'); }) });
  expect(said().alert).toEqual(['The chosen files could not be read. Choose them again.']);
  expect(root.querySelectorAll('table')).toHaveLength(1);
  expect(sets.publish).not.toHaveBeenCalled();
});

it('tells each way the platform does not store a set, with its own reason (Req 14.5)', async () => {
  const { button, confirm, pick, root, said, sets, session } = await hosted({ publish: true });
  await pick(...files());
  await confirm();

  // Its reason about these documents: the files stay, and the list is as it was.
  sets.publish.mockRejectedValueOnce(refusal(422, 'invalid_asset_bundle', 'The set does not load: <b>shapes</b> are missing.'));
  button('Publish')!.click();
  await settle();
  expect(said()).toEqual({ status: [], alert: ['The platform did not take the set. The set does not load: <b>shapes</b> are missing.'] });
  expect(root.querySelector('[role=alert] b')).toBeNull();
  expect(sets.list).toHaveBeenCalledOnce();
  expect(root.querySelectorAll('table')).toHaveLength(2);
  expect(root.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true);

  const cases: [Error, string][] = [
    [refusal(409, 'asset_namespace_taken'), 'The set\'s address already holds different documents. A set is published once at its address.'],
    [refusal(503, 'unavailable'), 'The platform cannot publish a set now. Try again later.'],
    [new Error('offline'), 'The platform did not confirm the set. The list shows what is stored.'],
    [refusal(404, 'not_found'), 'The workspace is no longer available to this account.'],
  ];
  let reads = 1;
  for (const [error, text] of cases) {
    sets.publish.mockRejectedValueOnce(error);
    button('Publish')!.click();
    await settle();
    expect(said()).toEqual({ status: [], alert: [text] });
    // What is stored, and what the account may do, is read again.
    expect(sets.list).toHaveBeenCalledTimes(++reads);
    expect(session.metamodelSetBusy).toBe(false);
  }
  expect(sets.publish).toHaveBeenCalledTimes(5);
});

it('withdraws the form from an account that can no longer publish (Req 14.5)', async () => {
  const { button, confirm, pick, root, said, sets, state } = await hosted({ publish: true });
  await pick(...files());
  await confirm();
  sets.publish.mockImplementationOnce(async () => {
    state.list = { publish: false, namespace: WORKSPACE, sets: [PINNED, OTHER] };
    throw refusal(403, 'forbidden');
  });
  button('Publish')!.click();
  await settle();
  expect(said()).toEqual({ status: [], alert: ['This account can no longer publish a set for this workspace.'] });
  expect(root.querySelector('form')).toBeNull();
  expect(root.textContent).toContain('Publishing a set is not offered to this account on this installation.');
});

it('shows the section in Administration only where the platform keeps sets (Req 14.5)', async () => {
  const withSets = await hosted({ publish: true }, AdminScreen);
  expect([...withSets.root.querySelectorAll('h2')].map(heading => heading.textContent)).toContain('Metamodel sets');
  expect(withSets.sets.list).toHaveBeenCalledOnce();
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  const without = await hosted(undefined, AdminScreen);
  expect([...without.root.querySelectorAll('h2')].map(heading => heading.textContent)).not.toContain('Metamodel sets');
  expect(without.sets.list).not.toHaveBeenCalled();
});

it('opens a draft of the open model on a set of its workspace, and says what follows (Req 14.6)', async () => {
  const { adopt, button, headings, open, root, rows, said, session, sets } =
    await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED, OTHER], { adoptable: true });
  // Each set is offered to the open model, by a button named for the set.
  expect(headings()).toEqual(['Metamodels', 'Address', 'Documents', 'Published', 'Open model']);
  expect(rows().map(row => row[4])).toEqual(['Adopt', 'Adopt']);
  const offered = () => [...root.querySelectorAll<HTMLButtonElement>('tbody button')];
  expect(offered().map(item => item.getAttribute('aria-label'))).toEqual([
    `Adopt the set at ${PINNED.namespace} for the open model`, `Adopt the set at ${OTHER.namespace} for the open model`]);
  expect(offered().every(item => !item.disabled)).toBe(true);
  expect(root.textContent).toContain('Nothing is sent until the draft is submitted');
  expect(root.textContent).not.toContain('Adopting needs the current version');
  expect(session.adoption).toBeUndefined();
  expect(sets.list).toHaveBeenCalledOnce();

  offered()[1]!.click();
  await settle();
  // The source opened the branch on the set the platform listed, and the session holds that draft.
  expect(adopt).toHaveBeenCalledExactlyOnceWith(OTHER);
  expect(open).toHaveBeenCalledTimes(2);
  expect(session.adoption).toEqual({ id: OTHER.id, sha256: OTHER.sha256 });
  expect(session.openModel?.platform?.adoptMetamodelSet).toBeUndefined();
  expect(said()).toEqual({ status: [expect.stringContaining('The draft declares the metamodels of this set.')], alert: [] });
  expect(said().status[0]).toContain('Discarding the draft ends the adoption.');
  // The list is read for the draft, which names its set. Nothing more is offered while it is open.
  expect(sets.list).toHaveBeenCalledTimes(2);
  expect(rows().map(row => row[4])).toEqual(['', 'The open draft adopts this set']);
  expect(offered()).toEqual([]);
  expect(root.textContent).not.toContain('Nothing is sent until the draft is submitted');

  // Discarding the draft ends the adoption: the branch opens as it is published, and the sets are offered again.
  await session.discard();
  await settle();
  expect(open).toHaveBeenCalledTimes(3);
  expect(open.mock.calls.at(-1)).toHaveLength(1);
  expect(session.adoption).toBeUndefined();
  expect(rows().map(row => row[4])).toEqual(['Adopt', 'Adopt']);
  expect(said()).toEqual({ status: [], alert: [] });
  expect(button('Adopt')).toBeDefined();
});

it('offers a set only to an account and a model that can take one (Req 14.6)', async () => {
  // The platform lets this account adopt nothing: the list is as it was.
  const reader = await hosted({ publish: true, adopt: false }, MetamodelSetsPanel, [PINNED, OTHER], { adoptable: true });
  expect(reader.headings()).toEqual(['Metamodels', 'Address', 'Documents', 'Published']);
  expect(reader.root.querySelector('tbody button')).toBeNull();
  expect(reader.root.textContent).not.toContain('Adopting a set');
  expect(await reader.session.adoptMetamodelSet(PINNED)).toEqual({ outcome: 'forbidden' });
  expect(reader.adopt).not.toHaveBeenCalled();
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  // A model on a set takes no other one: the source offers no draft, whatever the account may do.
  const taken = await hosted({ publish: true, adopt: true });
  expect(taken.headings()).toEqual(['Metamodels', 'Address', 'Documents', 'Published']);
  expect(taken.rows()[0]![0]).toContain('The open version uses this set');
  expect(taken.root.querySelector('tbody button')).toBeNull();
  expect(await taken.session.adoptMetamodelSet(OTHER)).toEqual({ outcome: 'forbidden' });
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  // An older version of the branch is no place to start from: the set is shown, and why it cannot be taken now.
  const behind = await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED], { adoptable: true, behind: true });
  const offered = behind.root.querySelector<HTMLButtonElement>('tbody button')!;
  expect(offered.disabled).toBe(true);
  expect(behind.root.textContent).toContain('Adopting needs the current version of this branch, with no draft and no edit in progress.');
  offered.click();
  await settle();
  expect(await behind.session.adoptMetamodelSet(PINNED)).toEqual({ outcome: 'failed' });
  // A set the platform did not list for this workspace is not asked for either.
  expect(await behind.session.adoptMetamodelSet({ ...PINNED })).toEqual({ outcome: 'failed' });
  expect(behind.adopt).not.toHaveBeenCalled();
});

it('says why the model was not opened on a set, and keeps the open model (Req 14.6)', async () => {
  const { adopt, capabilities, root, rows, said, session, sets, state } =
    await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED, OTHER], { adoptable: true });
  const before = session.openModel;
  const click = async () => {
    root.querySelector<HTMLButtonElement>('tbody button')!.click();
    await settle();
  };

  // The set, or the model on it, does not open: the reason is the platform's or the kernel's own sentence, as text.
  adopt.mockRejectedValueOnce(new Error('The metamodel bundle "<b>1</b>" does not match the pin of this version.'));
  await click();
  expect(said()).toEqual({ status: [], alert: [
    'The model could not be opened on this set. The metamodel bundle "<b>1</b>" does not match the pin of this version.'] });
  expect(root.querySelector('.law-sets-reason b')).toBeNull();
  expect(session.openModel).toBe(before);
  expect(session.adoption).toBeUndefined();
  expect(session.busy).toBe(false);
  expect(sets.list).toHaveBeenCalledOnce();
  expect(rows().map(row => row[4])).toEqual(['Adopt', 'Adopt']);

  // The account's access, or the workspace's list, is not what was shown: both are read again.
  const reads = capabilities.mock.calls.length;
  adopt.mockRejectedValueOnce(refusal(404, 'not_found'));
  await click();
  expect(said().alert).toEqual(['The set is no longer available to this account.']);
  expect(sets.list).toHaveBeenCalledTimes(2);
  expect(capabilities.mock.calls.length).toBeGreaterThan(reads);

  state.list = { publish: false, namespace: WORKSPACE, sets: [OTHER] };
  adopt.mockRejectedValueOnce(refusal(403, 'forbidden'));
  await click();
  expect(said().alert).toEqual(['This account can no longer adopt a set for this model.']);
  expect(rows().map(row => row[0])).toEqual([expect.stringContaining('Cost Metamodel')]);
  expect(session.openModel).toBe(before);
  expect(adopt).toHaveBeenCalledTimes(3);
});

it('reads the lists of the workspace again for each model the session opens (Req 14.4, Req 14.5)', async () => {
  const { members, pick, root, said, session, sets } =
    await hosted({ publish: true }, AdminScreen, [PINNED, OTHER], { members: true });
  const table = (heading: string) => [...root.querySelectorAll('table')]
    .find(item => [...item.querySelectorAll('thead th')].some(cell => cell.textContent?.trim() === heading));
  const addresses = () => [...table('Address')?.querySelectorAll('tbody tr') ?? []].map(row => row.children[1]!.textContent?.trim());
  expect([sets.list.mock.calls.length, members.list.mock.calls.length]).toEqual([1, 1]);
  expect(addresses()).toEqual([PINNED.namespace, OTHER.namespace]);
  expect(table('Account')?.textContent).toContain('admin');
  await pick(...files());
  expect(table('File')?.textContent).toContain('service-operations-onto.ttl');

  // Another version of the branch is another open model: its workspace's members and sets are read for it.
  await session.refreshVersion();
  await settle();
  expect([sets.list.mock.calls.length, members.list.mock.calls.length]).toEqual([2, 2]);
  expect(addresses()).toEqual([PINNED.namespace, OTHER.namespace]);
  expect(table('Account')?.textContent).toContain('admin');
  // What was chosen for the model before is not kept for this one.
  expect(table('File')).toBeUndefined();
  expect(root.querySelector<HTMLInputElement>('input[type=file]')).not.toBeNull();
  expect(said()).toEqual({ status: [], alert: [] });
});
