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
import type { PublishedSet, PublishedSetList, SetCheck, SetDocument } from '../src/sources/metamodel-sets';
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
  id: digit.repeat(64), sha256: 'f'.repeat(64), namespace, revision: 1, publishedAt: '2026-12-11T09:00:00Z',
  documents: ['onto', 'shapes', 'metamodel'].map(part => ({ iri: `${namespace}${part}#`, sha256: 'e'.repeat(64) })),
  metamodels: [{ iri: `${namespace}metamodel#M`, name, version: '1.0' }], ...over,
});
const PINNED = set('1', `${WORKSPACE}risk/2.0/`, 'Risk Metamodel');
const OTHER = set('2', `${WORKSPACE}cost/1.0/`, 'Cost Metamodel', {
  metamodels: [{ iri: `${WORKSPACE}cost/1.0/metamodel#A`, name: 'Cost Metamodel', version: '' },
    { iri: `${WORKSPACE}cost/1.0/metamodel#B`, name: 'Budget Metamodel', version: '3.1' }],
});
const STORED = set('3', BASE, 'Service operations Metamodel');
// The next revision at the address of the set the open version is on (PD-16).
const LATER = set('4', PINNED.namespace, 'Risk Metamodel', { revision: 2, publishedAt: '2026-12-15T09:00:00Z' });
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
 * the model is on the bundled assets and the account may edit it, so that it can take a set. `movable`: the
 * model is on a set and the account may edit it, so that it can move to another revision of the set. `behind`:
 * the open version is no longer the head of its branch. `members`: the account manages the workspace's members.
 * `access.check`: the list says that the account checks the sets with the platform's kernel.
 */
async function hosted(access: { publish: boolean; adopt?: boolean; check?: boolean } | undefined, component: Component = MetamodelSetsPanel,
  listed = [PINNED, OTHER], setup: { adoptable?: boolean; movable?: boolean; behind?: boolean; members?: boolean } = {}) {
  const source = createStubSource();
  const state: { list: PublishedSetList | Error } = {
    list: { publish: !!access?.publish, check: !!access?.check, namespace: WORKSPACE, sets: listed },
  };
  const sets = {
    list: vi.fn(async () => {
      if (state.list instanceof Error) throw state.list;
      return state.list;
    }),
    publish: vi.fn(async (_documents: readonly SetDocument[]): Promise<{ set: PublishedSet; created: boolean }> => {
      state.list = { publish: true, check: !!access?.check, namespace: WORKSPACE, sets: [...listed, STORED] };
      return { set: STORED, created: true };
    }),
    // The platform's kernel loads every set unless a test says otherwise.
    check: vi.fn(async (id: string): Promise<SetCheck> => ({ id, loads: true })),
  };
  // As the platform source does, each reading of the account's access is a new record.
  const granted: { publish: boolean; adopt: boolean } | undefined = access && { publish: access.publish, adopt: access.adopt ?? false };
  const capabilities = vi.fn(async () => ({
    ...await source.capabilities(), ...(setup.adoptable || setup.movable ? { write: 'propose' as const } : {}),
    ...(setup.members ? { administer: true, manageMembers: true } : {}), ...(granted ? { metamodelSets: { ...granted } } : {}),
  }));
  const members = { list: vi.fn(async () => DIRECTORY), add: vi.fn(), update: vi.fn(), remove: vi.fn(), invite: vi.fn(), revokeInvitation: vi.fn() };
  let opened: ModelRef | undefined;
  // The branch as the platform source opens it: as it is published, or as the draft that adopts a set or moves
  // to another revision of the set it is on.
  const pin = setup.adoptable ? BUNDLED : { id: PINNED.id, sha256: '0'.repeat(64) };
  const open = vi.fn(async (ref: ModelRef, adoption?: PublishedSet): Promise<OpenModel> => {
    opened = ref;
    const model = await source.open(ref);
    const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: setup.behind ? 'newer' : model.base.id };
    return { ...model, platform: {
      branch, assetBundle: pin, metamodelSets: sets,
      ...(adoption ? { adoption: { id: adoption.id, sha256: adoption.sha256, ...(setup.movable ? { from: pin } : {}) } } : {}),
      ...(setup.adoptable && !adoption ? { adoptMetamodelSet: adopt } : {}),
      ...(setup.movable && !adoption ? { moveToRevision: move } : {}),
      ...(setup.members ? { members } : {}),
      branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn() } };
  });
  const adopt = vi.fn(async (chosen: PublishedSet): Promise<OpenModel> => open(opened!, chosen));
  const move = vi.fn(async (chosen: PublishedSet): Promise<OpenModel> => open(opened!, chosen));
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
  return { adopt, button, capabilities, confirm, headings, members, move, open, pick, root, rows, said, session, sets, state };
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
    [`Risk Metamodel, version 1.0 ${PINNED.metamodels[0]!.iri}The open version uses this set`, PINNED.namespace, '1', '3', date],
    [`Cost Metamodel ${OTHER.metamodels[0]!.iri}Budget Metamodel, version 3.1 ${OTHER.metamodels[1]!.iri}`, OTHER.namespace, '1', '3', date],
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

  state.list = { publish: false, check: false, sets: [] };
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
  // The address holds no set yet: these files would be its first revision.
  expect(root.textContent).not.toContain('of a set is published at this address');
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
  listed({ publish: true, check: false, namespace: WORKSPACE, sets: [PINNED, OTHER] });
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
  const { button, confirm, pick, root, rows, said, sets, state } = await hosted({ publish: true });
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

  // The same files again: the address is known to hold a revision, and the platform answers the stored one.
  sets.publish.mockImplementationOnce(async () => ({ set: STORED, created: false }));
  await pick(...files());
  expect(said().status).toEqual([]);
  expect(root.textContent).toContain('Revision 1 of a set is published at this address. These files become its revision 2 if ' +
    'they keep its metamodels with their language versions and every type, field, viewpoint and concept it defines, and ' +
    'give each changed document a new version. Files of a published revision change nothing.');
  await confirm();
  button('Publish')!.click();
  await settle();
  expect(said()).toEqual({ status: [`This set is already published at ${BASE}.`], alert: [] });

  // Other files at the address are its next revision, told as one; the list shows both (PD-16).
  const REVISED = set('5', BASE, 'Service operations Metamodel', { revision: 2, publishedAt: '2026-12-15T09:00:00Z' });
  sets.publish.mockImplementationOnce(async () => {
    state.list = { publish: true, check: false, namespace: WORKSPACE, sets: [PINNED, OTHER, STORED, REVISED] };
    return { set: REVISED, created: true };
  });
  await pick(...files().slice(0, 4), picked('service-operations-tax.ttl', generated[4]!.text + '\n# reviewed\n'));
  await confirm();
  button('Publish')!.click();
  await settle();
  expect(said()).toEqual({ status: [`Published at ${BASE} as revision 2.`], alert: [] });
  expect(rows().map(row => [row[1], row[2]])).toEqual([[PINNED.namespace, '1'], [OTHER.namespace, '1'], [BASE, '1'], [BASE, '2']]);
  // The next files at the address follow the latest revision.
  await pick(...files());
  expect(root.textContent).toContain('Revision 2 of a set is published at this address. These files become its revision 3 if');
  sets.publish.mockImplementationOnce(async () => ({ set: REVISED, created: false }));
  await confirm();
  button('Publish')!.click();
  await settle();
  expect(said()).toEqual({ status: [`This set is already published at ${BASE} as revision 2.`], alert: [] });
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

  // A later revision that does not keep what the latest one defines is refused with the platform's reason (PD-16).
  sets.publish.mockRejectedValueOnce(refusal(422, 'invalid_asset_bundle', `This set would be revision 2 of ${BASE}, which keeps ` +
    'what revision 1 defines. It no longer defines the field onto#supportTier. Publish a breaking change under a new version.'));
  button('Publish')!.click();
  await settle();
  expect(said().alert).toEqual([`The platform did not take the set. This set would be revision 2 of ${BASE}, which keeps what ` +
    'revision 1 defines. It no longer defines the field onto#supportTier. Publish a breaking change under a new version.']);
  expect(sets.list).toHaveBeenCalledOnce();

  const cases: [Error, string][] = [
    // An address takes later revisions: a refusal of one as taken is not a reason this workspace knows.
    [refusal(409, 'asset_namespace_taken'), 'The platform did not confirm the set. The list shows what is stored.'],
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
  expect(sets.publish).toHaveBeenCalledTimes(6);
});

it('withdraws the form from an account that can no longer publish (Req 14.5)', async () => {
  const { button, confirm, pick, root, said, sets, state } = await hosted({ publish: true });
  await pick(...files());
  await confirm();
  sets.publish.mockImplementationOnce(async () => {
    state.list = { publish: false, check: false, namespace: WORKSPACE, sets: [PINNED, OTHER] };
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
  expect(headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published', 'Open model']);
  expect(rows().map(row => row[5])).toEqual(['Adopt', 'Adopt']);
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
  expect(rows().map(row => row[5])).toEqual(['', 'The open draft adopts this set']);
  expect(offered()).toEqual([]);
  expect(root.textContent).not.toContain('Nothing is sent until the draft is submitted');

  // Discarding the draft ends the adoption: the branch opens as it is published, and the sets are offered again.
  await session.discard();
  await settle();
  expect(open).toHaveBeenCalledTimes(3);
  expect(open.mock.calls.at(-1)).toHaveLength(1);
  expect(session.adoption).toBeUndefined();
  expect(rows().map(row => row[5])).toEqual(['Adopt', 'Adopt']);
  expect(said()).toEqual({ status: [], alert: [] });
  expect(button('Adopt')).toBeDefined();
});

it('offers a set only to an account and a model that can take one (Req 14.6)', async () => {
  // The platform lets this account adopt nothing: the list is as it was.
  const reader = await hosted({ publish: true, adopt: false }, MetamodelSetsPanel, [PINNED, OTHER], { adoptable: true });
  expect(reader.headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);
  expect(reader.root.querySelector('tbody button')).toBeNull();
  expect(reader.root.textContent).not.toContain('Adopting a set');
  expect(await reader.session.adoptMetamodelSet(PINNED)).toEqual({ outcome: 'forbidden' });
  expect(reader.adopt).not.toHaveBeenCalled();
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  // A model on a set takes no other one: the source offers no draft, whatever the account may do.
  const taken = await hosted({ publish: true, adopt: true });
  expect(taken.headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);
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
  expect(rows().map(row => row[5])).toEqual(['Adopt', 'Adopt']);

  // The account's access, or the workspace's list, is not what was shown: both are read again.
  const reads = capabilities.mock.calls.length;
  adopt.mockRejectedValueOnce(refusal(404, 'not_found'));
  await click();
  expect(said().alert).toEqual(['The set is no longer available to this account.']);
  expect(sets.list).toHaveBeenCalledTimes(2);
  expect(capabilities.mock.calls.length).toBeGreaterThan(reads);

  state.list = { publish: false, check: false, namespace: WORKSPACE, sets: [OTHER] };
  adopt.mockRejectedValueOnce(refusal(403, 'forbidden'));
  await click();
  expect(said().alert).toEqual(['This account can no longer adopt a set for this model.']);
  expect(rows().map(row => row[0])).toEqual([expect.stringContaining('Cost Metamodel')]);
  expect(session.openModel).toBe(before);
  expect(adopt).toHaveBeenCalledTimes(3);
});

it('offers a model on the bundled assets the latest revision of each set (Req 14.6, PD-16)', async () => {
  const { adopt, root, rows, session } =
    await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED, OTHER, LATER], { adoptable: true });
  expect(rows().map(row => [row[1], row[2], row[5]])).toEqual([
    [PINNED.namespace, '1', ''], [OTHER.namespace, '1', 'Adopt'], [PINNED.namespace, '2', 'Adopt']]);
  // Each offer names its set by its address alone: one per address.
  expect([...root.querySelectorAll('tbody button')].map(item => item.getAttribute('aria-label'))).toEqual([
    `Adopt the set at ${OTHER.namespace} for the open model`, `Adopt the set at ${PINNED.namespace} for the open model`]);
  root.querySelectorAll<HTMLButtonElement>('tbody button')[1]!.click();
  await settle();
  expect(adopt).toHaveBeenCalledExactlyOnceWith(LATER);
  expect(session.adoption).toEqual({ id: LATER.id, sha256: LATER.sha256 });
});

it('moves a model on a set to another revision of it, and says what follows (Req 14.6, PD-16)', async () => {
  const { adopt, headings, move, open, root, rows, said, session, sets } =
    await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED, LATER, OTHER], { movable: true });
  // Only the other revision of the set the open version is on is offered: a model on a set takes no other set.
  expect(headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published', 'Open model']);
  expect(rows().map(row => [row[1], row[2], row[5]])).toEqual([
    [PINNED.namespace, '1', ''], [PINNED.namespace, '2', 'Use this revision'], [OTHER.namespace, '1', '']]);
  expect(rows()[0]![0]).toContain('The open version uses this set');
  const offered = () => [...root.querySelectorAll<HTMLButtonElement>('tbody button')];
  expect(offered().map(item => item.getAttribute('aria-label'))).toEqual([
    `Use revision 2 of the set at ${PINNED.namespace} for the open model`]);
  expect(offered()[0]!.disabled).toBe(false);
  expect(root.textContent).toContain('A model on a set moves to another revision of it by a change of its own.');
  expect(root.textContent).not.toContain('Adopting a set');
  expect(session.pinnedSet).toBe(PINNED);
  expect(session.revisionsToMoveTo).toEqual([LATER]);
  expect(await session.adoptMetamodelSet(LATER)).toEqual({ outcome: 'forbidden' });
  // A set the platform did not list, or the revision the model is on, is not asked for.
  expect(await session.moveToRevision({ ...LATER })).toEqual({ outcome: 'failed' });
  expect(await session.moveToRevision(PINNED)).toEqual({ outcome: 'failed' });
  expect(move).not.toHaveBeenCalled();

  offered()[0]!.click();
  await settle();
  // The source opened the head of the branch on the revision; the draft changes nothing but the pin.
  expect(move).toHaveBeenCalledExactlyOnceWith(LATER);
  expect(adopt).not.toHaveBeenCalled();
  expect(open).toHaveBeenCalledTimes(2);
  expect(session.adoption).toEqual({ id: LATER.id, sha256: LATER.sha256, from: { id: PINNED.id, sha256: '0'.repeat(64) } });
  expect(session.moving).toBe(true);
  expect(session.dirty).toBe(false);
  expect(session.submittable).toBe(true);
  expect(session.atCleanHead).toBe(false);
  expect(said()).toEqual({ status: ['The draft is on revision 2 of this set. Check it under Review changes and submit it: the ' +
    'model is on that revision once the change is published. Discarding the draft keeps the revision the model is on.'], alert: [] });
  // The version the draft starts from is still on its revision; the draft names the one it moves to.
  expect(sets.list).toHaveBeenCalledTimes(2);
  expect(rows().map(row => row[5])).toEqual(['', 'The open draft moves to this revision', '']);
  expect(rows()[0]![0]).toContain('The open version uses this set');
  expect(offered()).toEqual([]);
  expect(root.textContent).not.toContain('A model on a set moves to another revision');

  // Discarding the draft keeps the revision the model is on, and the other one is offered again.
  await session.discard();
  await settle();
  expect(open).toHaveBeenCalledTimes(3);
  expect(open.mock.calls.at(-1)).toHaveLength(1);
  expect([session.adoption, session.moving, session.submittable]).toEqual([undefined, false, false]);
  expect(rows().map(row => row[5])).toEqual(['', 'Use this revision', '']);
  expect(said()).toEqual({ status: [], alert: [] });
});

it('offers a move only from the current version, and only to an account that may take a set (Req 14.6, PD-16)', async () => {
  // An account that adopts nothing moves nothing: the list is as it was.
  const reader = await hosted({ publish: false, adopt: false }, MetamodelSetsPanel, [PINNED, LATER], { movable: true });
  expect(reader.headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);
  expect(reader.root.querySelector('tbody button')).toBeNull();
  expect(reader.session.revisionsToMoveTo).toEqual([]);
  expect(await reader.session.moveToRevision(LATER)).toEqual({ outcome: 'forbidden' });
  expect(reader.move).not.toHaveBeenCalled();
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  // A set with one revision offers nothing to move to.
  const single = await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED, OTHER], { movable: true });
  expect(single.headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);
  expect(single.root.textContent).not.toContain('moves to another revision');
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  // An older version of the branch is no place to start from: the revision is shown, and why it cannot be taken now.
  const behind = await hosted({ publish: false, adopt: true }, MetamodelSetsPanel, [PINNED, LATER], { movable: true, behind: true });
  const offered = behind.root.querySelector<HTMLButtonElement>('tbody button')!;
  expect(offered.textContent?.trim()).toBe('Use this revision');
  expect(offered.disabled).toBe(true);
  expect(behind.root.textContent).toContain('Moving needs the current version of this branch, with no draft and no edit in progress.');
  expect(await behind.session.moveToRevision(LATER)).toEqual({ outcome: 'failed' });
  expect(behind.move).not.toHaveBeenCalled();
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

it('checks each listed set with the platform\'s kernel, one at a time, and shows what it made of each (Req 14.7)', async () => {
  const { button, headings, root, rows, said, session, sets } =
    await hosted({ publish: true, check: true }, MetamodelSetsPanel, [PINNED, OTHER, LATER]);
  const check = () => button('Check with this platform\'s kernel');
  expect(check()!.disabled).toBe(false);
  expect(root.textContent).toContain('The check loads each set as the platform loads it to read a version pinned to it, ' +
    'with the kernel the platform runs now. A newer kernel may not load a set an earlier one loaded. Nothing is changed.');
  expect(headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);

  // One set at a time, in the order of the list: the next is asked about once the platform has answered.
  const answers: ((answer: SetCheck) => void)[] = [];
  sets.check.mockImplementation(() => new Promise<SetCheck>(resolve => { answers.push(resolve); }));
  check()!.click();
  await settle();
  expect(sets.check.mock.calls).toEqual([[PINNED.id]]);
  expect(said()).toEqual({ status: ['Checking set 1 of 3…'], alert: [] });
  // Nothing else is asked of the platform meanwhile.
  expect([check()!.disabled, button('Reload sets')!.disabled]).toEqual([true, true]);
  expect(root.querySelector<HTMLInputElement>('input[type=file]')!.disabled).toBe(true);
  answers[0]!({ id: PINNED.id, loads: true });
  await settle();
  expect(sets.check.mock.calls).toEqual([[PINNED.id], [OTHER.id]]);
  expect(said().status).toEqual(['Checking set 2 of 3…']);
  expect(headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published', 'This platform\'s kernel']);
  expect(rows().map(row => row[5])).toEqual(['Loads', 'Not checked', 'Not checked']);
  // The reason is the kernel's sentence about documents another account published: text, never markup.
  answers[1]!({ id: OTHER.id, loads: false, reason: 'The set could not load its metamodel <b>A</b>.' });
  await settle();
  answers[2]!({ id: LATER.id, loads: true });
  await settle();
  expect(rows().map(row => row[5])).toEqual(['Loads', 'Does not loadThe set could not load its metamodel <b>A</b>.', 'Loads']);
  expect(root.querySelector('.law-sets-reason b')).toBeNull();
  expect(said()).toEqual({ status: ['Sets that do not load with this platform\'s kernel: 1 of 3 checked. A version pinned to ' +
    'such a set fails when it is read.'], alert: [] });
  expect([check()!.disabled, session.metamodelSetBusy]).toEqual([false, false]);

  // Checked again, every set loads.
  sets.check.mockImplementation(async (id: string) => ({ id, loads: true }));
  check()!.click();
  await settle();
  expect(rows().map(row => row[5])).toEqual(['Loads', 'Loads', 'Loads']);
  expect(said()).toEqual({ status: ['Every set loads with this platform\'s kernel.'], alert: [] });
  expect(sets.check).toHaveBeenCalledTimes(6);

  // The answers are for the list as it was read: reading it again lets them go, and so does another open model.
  button('Reload sets')!.click();
  await settle();
  expect(headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);
  expect(said()).toEqual({ status: [], alert: [] });
  check()!.click();
  await settle();
  expect(headings()).toHaveLength(6);
  await session.refreshVersion();
  await settle();
  expect(headings()).toEqual(['Metamodels', 'Address', 'Revision', 'Documents', 'Published']);
  expect(said()).toEqual({ status: [], alert: [] });
});

it('stops at an answer that is not about a set, keeps what it reached and says why (Req 14.7)', async () => {
  const { button, headings, rows, said, session, sets, state } =
    await hosted({ publish: false, check: true }, MetamodelSetsPanel, [PINNED, OTHER]);
  const check = async () => {
    button('Check with this platform\'s kernel')!.click();
    await settle();
  };
  // The platform checks no set now: the first answer stays, and the other set is not checked.
  sets.check.mockResolvedValueOnce({ id: PINNED.id, loads: true }).mockRejectedValueOnce(refusal(503, 'unavailable'));
  await check();
  expect(rows().map(row => row[5])).toEqual(['Loads', 'Not checked']);
  expect(said()).toEqual({ status: ['The sets checked load with this platform\'s kernel: 1 of 2.'],
    alert: ['The platform cannot check a set now. Try again later.'] });
  expect(sets.list).toHaveBeenCalledOnce();
  expect(session.metamodelSetBusy).toBe(false);

  // No answer, or one that says nothing of the set.
  sets.check.mockRejectedValueOnce(new Error('offline'));
  await check();
  expect(said()).toEqual({ status: [], alert: ['The check did not finish. Try again.'] });
  expect(headings()).toHaveLength(5);
  expect(sets.list).toHaveBeenCalledOnce();

  // The workspace, or the account's role, is not what the list said: the list is read again.
  sets.check.mockRejectedValueOnce(refusal(404, 'not_found'));
  await check();
  expect(said()).toEqual({ status: [], alert: ['The workspace is no longer available to this account.'] });
  expect(sets.list).toHaveBeenCalledTimes(2);
  state.list = { publish: false, check: false, namespace: WORKSPACE, sets: [PINNED, OTHER] };
  sets.check.mockResolvedValueOnce({ id: PINNED.id, loads: true }).mockRejectedValueOnce(refusal(403, 'forbidden'));
  await check();
  expect(said()).toEqual({ status: [], alert: ['This account can no longer check the sets of this workspace.'] });
  expect(sets.list).toHaveBeenCalledTimes(3);
  expect(button('Check with this platform\'s kernel')).toBeUndefined();
  expect(headings()).toHaveLength(5);
  expect(sets.check).toHaveBeenCalledTimes(6);
});

it('offers the check where the platform says the account may, for a list that has a set (Req 14.7)', async () => {
  const reader = await hosted({ publish: true });
  expect(reader.button('Check with this platform\'s kernel')).toBeUndefined();
  expect(reader.root.textContent).not.toContain('The check loads each set');
  expect(await reader.session.checkMetamodelSets()).toEqual({ outcome: 'forbidden' });
  expect(reader.sets.check).not.toHaveBeenCalled();
  mounted!.unmount();
  await stop!();
  document.body.replaceChildren();

  const empty = await hosted({ publish: false, check: true }, MetamodelSetsPanel, []);
  expect(empty.button('Check with this platform\'s kernel')).toBeUndefined();
  expect(empty.root.textContent).toContain('This workspace has published no metamodel set.');
  expect(await empty.session.checkMetamodelSets()).toEqual({ outcome: 'failed' });
  expect(empty.sets.check).not.toHaveBeenCalled();
});
