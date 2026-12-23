import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BundledAssetSource, dereferenceUrl, type AssetSource } from '@linked.archi/kernel/metamodel-manager/asset-sources.js';
import { createPinia, getActivePinia } from 'pinia';
import { createApp } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LaWorkspaceElement } from '@linked.archi/workspace';
import type { StudioHostOpen, StudioHostReply } from '@linked.archi/metamodel-studio/host';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import MetamodelSetsPanel from '../src/features/admin/MetamodelSetsPanel.vue';
import { createTranslator } from '../src/i18n';
import { EditableModel } from '../src/model/editor-session';
import { openLocal } from '../src/sources/local-source';
import type { PublishedSet, PublishedSetList, SetDocument } from '../src/sources/metamodel-sets';
import type { ModelSource, OpenModel } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

// Administration with the Metamodel Studio (Req 14.2, PD-21): a hosted model on ArchiMate 4.0, read with the
// kernel's own editor, in a workspace whose sets are under one address. The studio's page is not loaded here: the
// test answers over the port as the page does, and the browser suite opens the page itself.
const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const seed = readFileSync(join(kernel, 'fixtures/interoperability/shop-seed.ttl'), 'utf8');
const SHOP = 'https://example.org/acme/shop/';
const ARCHIMATE = 'https://meta.linked.archi/archimate4/metamodel#ArchiMate4';
const WORKSPACE = 'https://platform.qualification.example.org/meta/acme/architecture/';
const BASE = `${WORKSPACE}operations/1.0.0/`;
const BUNDLED = { id: 'la-gram-bundled', sha256: '0'.repeat(64) };
// The documents the studio generated for one extension of ArchiMate 4.0 under that address.
const folder = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/metamodel-set');
const generated = readdirSync(folder).sort().map(name => ({ name, text: readFileSync(join(folder, name), 'utf8') }));
const stored: readonly SetDocument[] = generated.map(({ name, text }) => (
  { iri: `${BASE}${name.replace(/^service-operations-|\.ttl$/g, '')}#`, name, content: text }));

const set = (digit: string, namespace: string, name: string, revision = 1): PublishedSet => ({
  id: digit.repeat(64), sha256: 'f'.repeat(64), namespace, revision, publishedAt: '2026-12-11T09:00:00Z',
  documents: ['onto', 'metamodel'].map(part => ({ iri: `${namespace}${part}#`, sha256: 'e'.repeat(64) })),
  metamodels: [{ iri: `${namespace}metamodel#M`, name, version: '1.0' }],
});
const RISK = set('1', `${WORKSPACE}risk/2.0/`, 'Risk Metamodel');
const RISK_LATER = set('2', RISK.namespace, 'Risk Metamodel', 2);
const COST = set('3', `${WORKSPACE}cost/1.0/`, 'Cost Metamodel');
const MADE = set('4', BASE, 'Service operations');
const EXTENSION = `${BASE}metamodel#ServiceOperations`;
/** The installation's languages, with the documents of the published set beside them: what a model on that set is read with. */
function withPublishedSet(): AssetSource {
  const documents = new Map(stored.map(({ iri, content }) => [dereferenceUrl(iri), content]));
  const bundled = new BundledAssetSource();
  return { kind: 'chain', fetch: async iri => {
    const found = documents.get(dereferenceUrl(iri));
    if (found === undefined) return iri.startsWith(BASE) ? null : bundled.fetch(iri);
    return { documentIri: iri, text: found, format: 'text/turtle', origin: 'uploaded' };
  } };
}
const refusal = (status: number, code: string, message = 'The platform says why.') => Object.assign(new Error(message), { status, code });

async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setTimeout(resolve));
}

/** A hosted source for the shop model, with the sets its workspace published and what the account may do with them. */
function hosted() {
  const stub = createStubSource();
  const state = {
    listed: [RISK, RISK_LATER, COST] as PublishedSet[],
    namespace: WORKSPACE as string | undefined,
    publish: true,
    /** Whether the platform still names the workspace's sets for the account. */
    lists: true,
    /** Whether the source reads a stored set back. */
    reads: true,
    /** The next request for a set's documents is refused with this. */
    refuse: undefined as Error | undefined,
    /** Whether the model is on the published set: it then declares the set's metamodel beside its language. */
    onSet: false,
    version: 'first',
  };
  const sets = {
    list: vi.fn(async (): Promise<PublishedSetList> => ({
      publish: state.publish, check: false, ...(state.namespace === undefined ? {} : { namespace: state.namespace }), sets: state.listed,
    })),
    publish: vi.fn(async (_documents: readonly SetDocument[]) => {
      state.listed = [...state.listed, MADE];
      return { set: MADE, created: true };
    }),
    check: vi.fn(),
    documents: vi.fn(async (_set: PublishedSet): Promise<readonly SetDocument[]> => {
      const failure = state.refuse;
      state.refuse = undefined;
      if (failure) throw failure;
      return stored;
    }),
  };
  const opened: OpenModel[] = [];
  async function open(): Promise<OpenModel> {
    const editor = await EditableModel.open(seed, 'shop.ttl', { assetSource: state.onSet ? withPublishedSet() : new BundledAssetSource() });
    if (state.onSet) await editor.declareMetamodels([EXTENSION]);
    const local = await openLocal(editor);
    const branch = { id: 'main', name: 'main', modelId: 'shop', headVersion: state.version };
    const { documents, ...without } = sets;
    const handle: OpenModel = {
      ...local, ref: { iri: editor.iri, branchId: branch.id }, base: { id: state.version }, readOnly: false,
      platform: {
        branch, assetBundle: BUNDLED, metamodelSets: state.reads ? sets : without,
        branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn(),
      },
    };
    opened.push(handle);
    return handle;
  }
  const capabilities = vi.fn(async () => ({
    ...await stub.capabilities(), administer: true, write: 'propose' as const,
    ...(state.lists ? { metamodelSets: { publish: state.publish, adopt: false } } : {}),
  }));
  const source: ModelSource = {
    ...stub, capabilities, open: async () => open(),
    listModels: async () => [{ ref: { iri: SHOP + 'model', branchId: 'main' }, label: 'Acme online shop', latest: { id: state.version } }],
  };
  return { opened, sets, source, state };
}

/** The studio's page as the dialog sees it: the window it posts the one open message to, and the port it answers over. */
function studioPage(root: ShadowRoot) {
  const posted: { input: StudioHostOpen; origin: string; port: MessagePort }[] = [];
  const requests: unknown[] = [];
  const frame = () => root.querySelector<HTMLIFrameElement>('dialog iframe');
  return {
    frame, posted, requests,
    /** The frame's document has loaded: the dialog posts what to open. */
    async load() {
      const target = frame()!;
      Object.defineProperty(target, 'contentWindow', { configurable: true, value: {
        postMessage: (input: StudioHostOpen, origin: string, transfer: MessagePort[]) => {
          const port = transfer[0]!;
          port.onmessage = event => { requests.push(event.data); };
          posted.push({ input, origin, port });
        },
      } });
      target.dispatchEvent(new Event('load'));
      await settle();
    },
    /** The page answers over the port, as its host contract says. */
    async answer(reply: StudioHostReply) {
      posted.at(-1)!.port.postMessage(reply);
      await settle();
    },
  };
}

let element: LaWorkspaceElement | undefined;

/** The whole workspace on the Administration screen, as a host embeds it. */
async function administration(given = hosted(), assetBase = '/workspace/') {
  await import('@linked.archi/workspace');
  element = document.createElement('la-workspace') as LaWorkspaceElement;
  element.config = { source: given.source, assetBase };
  document.body.append(element);
  await vi.waitFor(() => expect(link('Administration')).toBeDefined(), { timeout: 20_000 });
  await go('Administration');
  await vi.waitFor(() => expect(root().querySelector('.law-sets table')).not.toBeNull());
  await settle();
  return { ...given, page: studioPage(root()) };
}

/** The section alone, over a store the test holds, to open another version of the model under it. */
async function section(given = hosted()) {
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  await session.start(given.source);
  const app = createApp(MetamodelSetsPanel);
  app.use(pinia);
  app.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en' }, {}), t: createTranslator('en'), emit: () => {} });
  const host = document.createElement('div');
  document.body.append(host);
  app.mount(host);
  await settle();
  return { ...given, host, session, async end() { app.unmount(); await session.stop(); } };
}

const root = () => element!.shadowRoot!;
const link = (name: string) => [...root().querySelectorAll<HTMLAnchorElement>('nav a')].find(item => item.textContent?.trim() === name);
async function go(name: string) {
  link(name)!.click();
  await settle();
}
const button = (name: string, within: ParentNode = root()) =>
  [...within.querySelectorAll('button')].find(item => item.textContent?.trim() === name);
const dialog = () => root().querySelector<HTMLDialogElement>('dialog.law-studio-session');
const panel = () => root().querySelector<HTMLElement>('.law-sets')!;
const block = () => root().querySelector<HTMLElement>('.law-sets-studio');
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const said = (within: ParentNode = root()) => ({
  status: [...within.querySelectorAll('[role=status]')].map(text),
  alert: [...within.querySelectorAll('[role=alert]')].map(text),
});
const headings = () => [...panel().querySelectorAll('table')[0]!.querySelectorAll('thead th')].map(text);
const focused = () => text(root().activeElement);
// Whether the frame takes no input. jsdom has no `inert` property, so the binding stays an attribute that says which.
const inert = (frame: HTMLIFrameElement) => (frame.getAttribute('inert') ?? 'false') !== 'false';
/** Whether the element says that leaving the page loses work. */
function leavingAsks(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
async function click(target: HTMLElement | undefined) {
  expect(target).toBeDefined();
  // A person presses the button they are on.
  target!.focus();
  target!.click();
  await settle();
}

beforeEach(() => {
  // jsdom has no modal dialogs: one that is shown is open, and closing it says so, as a browser does.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(async () => {
  vi.useRealTimers();
  element?.remove();
  element = undefined;
  document.body.replaceChildren();
  await settle();
  history.replaceState(null, '', '/');
});

it('offers the studio to an account that may publish, for a language of the installation (Req 14.2)', async () => {
  const { page } = await administration();
  expect(text(block()!.querySelector('h3'))).toBe('Make an extension in Metamodel Studio');
  // The language the open model declares, with its version: what a new extension extends.
  const select = block()!.querySelector('select')!;
  expect(text(select.closest('label'))).toContain('Language to extend');
  expect([...select.options].map(option => [option.value, text(option)])).toEqual([[ARCHIMATE, 'ArchiMate 4.0 Metamodel, version 4.0']]);
  const start = button('New extension')!;
  expect(start.disabled).toBe(false);
  expect(text(root().querySelector(`[id="${start.getAttribute('aria-describedby')}"]`))).toContain('Nothing is sent from it.');

  // The next revision follows the latest one at an address: the earlier revision is not edited.
  expect(headings().at(-1)).toBe('Metamodel Studio');
  const rows = [...panel().querySelectorAll('table')[0]!.querySelectorAll('tbody tr')];
  expect(rows.map(row => text(row.lastElementChild))).toEqual(['', 'Edit next revision', 'Edit next revision']);
  expect(rows.map(row => row.querySelector('td:last-child button')?.getAttribute('aria-label'))).toEqual([undefined,
    `Edit the next revision of the set at ${RISK.namespace} in Metamodel Studio`, `Edit the next revision of the set at ${COST.namespace} in Metamodel Studio`]);
  expect(panel().textContent).toContain('Metamodel Studio opens a set only when it can write the set\'s documents again as they are, '
    + 'apart from the descriptions it writes in its own words. These are the descriptions of the viewpoint catalog, of the metamodel '
    + 'and of every document except the ontology. In the next revision, Metamodel Studio replaces these descriptions with its current '
    + 'wording, also where they were edited or added by hand.');

  // Nothing is framed, and nothing is asked of the platform, until an action is taken.
  expect(dialog()).toBeNull();
  expect(page.frame()).toBeNull();
  expect(leavingAsks()).toBe(false);
}, 10_000);

it('offers no studio where nothing could be published from it (Req 14.2)', async () => {
  // An account that publishes nothing.
  const reader = hosted();
  reader.state.publish = false;
  await administration(reader);
  expect(block()).toBeNull();
  expect(headings()).not.toContain('Metamodel Studio');
  element!.remove();

  // A platform that names no address for the workspace's sets: an extension would have no place.
  const unplaced = hosted();
  unplaced.state.namespace = undefined;
  await administration(unplaced);
  expect(block()).toBeNull();
  expect(headings()).not.toContain('Metamodel Studio');
  element!.remove();

  // A source that does not read a stored set back makes new extensions, and edits no revision.
  const writer = hosted();
  writer.state.reads = false;
  await administration(writer);
  expect(button('New extension')).toBeDefined();
  expect(headings()).not.toContain('Metamodel Studio');
  expect(button('Edit next revision')).toBeUndefined();
}, 20_000);

it('makes a new extension in the studio, keeps it while another screen is open and publishes what it hands over (Req 14.2, 14.5)', async () => {
  const { page, sets } = await administration();
  await click(button('New extension'));

  // The studio's own page, beside the workspace, in a dialog of the shell: not of the screen that opened it.
  expect(dialog()!.parentElement).toBe(root().querySelector('.law-root'));
  expect(dialog()!.hasAttribute('open')).toBe(true);
  expect(text(dialog()!.querySelector('h2'))).toBe('New extension');
  expect(dialog()!.getAttribute('aria-labelledby')).toBe(dialog()!.querySelector('h2')!.id);
  const frame = page.frame()!;
  expect(frame.getAttribute('src')).toBe(new URL('/workspace/metamodel-studio/index.html?host', location.href).href);
  expect(frame.title).toBe('Metamodel Studio');
  expect(said(dialog()!)).toEqual({ status: ['Opening Metamodel Studio…'], alert: [] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(true);
  expect(inert(frame)).toBe(true);
  // What is made there is this page's alone: leaving asks first.
  expect(leavingAsks()).toBe(true);
  // It is continued or discarded once its dialog is closed, not from under it.
  expect(button('Continue in Metamodel Studio')!.disabled).toBe(true);
  expect(button('Discard')!.disabled).toBe(true);

  // One message to the page, for its own origin, with the port everything else goes over.
  await page.load();
  expect(page.posted).toHaveLength(1);
  const { input, origin } = page.posted[0]!;
  expect(origin).toBe(location.origin);
  expect(input).toEqual({
    type: 'metamodel-studio:open', protocol: 1, address: WORKSPACE,
    base: ['metamodel', 'onto', 'tax'].map(part => ({
      name: `archimate4-${part}.ttl`, text: readFileSync(join(kernel, `assets/archimate4/archimate4-${part}.ttl`), 'utf8'),
    })),
    published: [RISK.namespace, COST.namespace], theme: 'light',
  });
  // A plain record crosses to the frame: not the store's view of one.
  expect(() => structuredClone(input)).not.toThrow();
  expect(sets.documents).not.toHaveBeenCalled();

  await page.answer({ type: 'ready', baseIri: `${WORKSPACE}extension/1.0/`, revision: null, version: '1.0.0', changed: false, problems: [] });
  expect(said(dialog()!)).toEqual({ status: [], alert: [] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(false);
  expect(inert(frame)).toBe(false);
  // Documents nobody asked for are not taken.
  await page.answer({ type: 'files', changed: true, files: generated });
  expect(dialog()!.hasAttribute('open')).toBe(true);
  expect(panel().querySelector('form tbody')).toBeNull();

  // Something was made: closing the dialog keeps it, and Administration says where it is.
  await page.answer({ type: 'state', changed: true, problems: [] });
  await click(button('Close', dialog()!));
  expect(dialog()!.hasAttribute('open')).toBe(false);
  expect(page.frame()).toBe(frame);
  expect(text(block()!.querySelector('.law-sets-studio-open p'))).toBe('A new extension is open in Metamodel Studio. '
    + 'It is kept until its documents are published, it is discarded or this page is closed. Files are chosen once it has ended.');
  expect(focused()).toBe('Continue in Metamodel Studio');
  expect(button('New extension')!.disabled).toBe(true);
  expect([...panel().querySelectorAll<HTMLButtonElement>('td:last-child button')].every(item => item.disabled)).toBe(true);
  expect(panel().querySelector<HTMLInputElement>('input[type=file]')!.disabled).toBe(true);
  expect(leavingAsks()).toBe(true);

  // Another screen, and back: the same frame, so what the studio shows is what was left.
  await go('Inventory');
  expect(root().querySelector('.law-sets')).toBeNull();
  expect(page.frame()).toBe(frame);
  await go('Administration');
  await vi.waitFor(() => expect(button('Continue in Metamodel Studio')).toBeDefined());
  expect(page.frame()).toBe(frame);
  expect(page.posted).toHaveLength(1);

  await click(button('Continue in Metamodel Studio'));
  expect(dialog()!.hasAttribute('open')).toBe(true);
  expect(page.frame()).toBe(frame);

  // Escape closes the dialog as Close does. A browser closes it on a second Escape whatever the page says:
  // the session is then where Administration continues it, not lost behind a dialog that is gone.
  const escape = new Event('cancel', { cancelable: true });
  dialog()!.dispatchEvent(escape);
  await settle();
  expect(escape.defaultPrevented).toBe(true);
  expect(dialog()!.hasAttribute('open')).toBe(false);
  await click(button('Continue in Metamodel Studio'));
  dialog()!.close();
  await settle();
  expect(focused()).toBe('Continue in Metamodel Studio');
  expect(page.frame()).toBe(frame);
  await click(button('Continue in Metamodel Studio'));
  expect(dialog()!.hasAttribute('open')).toBe(true);

  // The studio is asked for its documents, and says what stops it: its own sentences, as text.
  await click(button('Use these documents', dialog()!));
  expect(page.requests).toEqual([{ type: 'collect' }]);
  expect(said(dialog()!).status).toEqual(['Metamodel Studio is making the documents…']);
  expect(inert(frame)).toBe(true);
  expect(button('Close', dialog()!)!.disabled).toBe(true);
  // While it works, the dialog stays: its answer has somewhere to arrive.
  const early = new Event('cancel', { cancelable: true });
  dialog()!.dispatchEvent(early);
  await settle();
  expect(early.defaultPrevented).toBe(true);
  expect(dialog()!.hasAttribute('open')).toBe(true);
  await page.answer({ type: 'blocked', changed: true, problems: [
    { kind: 'extension', message: 'The file slug is the extension\'s name in its address: <b>1 to 63</b> letters.' },
    { kind: 'checks', message: '2 errors in Checks.', count: 2 },
  ] });
  const stops = () => [...dialog()!.querySelectorAll('[role=alert] li')].map(text);
  expect(said(dialog()!).status).toEqual([]);
  expect(text(dialog()!.querySelector('[role=alert]'))).toMatch(/^Metamodel Studio cannot hand its documents over yet:/);
  expect(stops()).toEqual(['The file slug is the extension\'s name in its address: <b>1 to 63</b> letters.', '2 errors in Checks.']);
  expect(dialog()!.querySelector('[role=alert] b')).toBeNull();
  expect(inert(frame)).toBe(false);
  // What is left is kept as the studio now says it, until nothing is.
  await page.answer({ type: 'state', changed: true, problems: [{ kind: 'checks', message: '1 error in Checks.', count: 1 }] });
  expect(stops()).toEqual(['1 error in Checks.']);
  await page.answer({ type: 'state', changed: true, problems: [] });
  expect(said(dialog()!).alert).toEqual([]);

  // An answer that is not documents is not taken.
  await click(button('Use these documents', dialog()!));
  await page.answer({ type: 'files', changed: true, files: [{ name: 'extension-onto.ttl' } as never] });
  expect(said(dialog()!).alert).toEqual(['Metamodel Studio did not hand over its documents.']);
  expect(dialog()!.hasAttribute('open')).toBe(true);

  await click(button('Use these documents', dialog()!));
  expect(page.requests).toHaveLength(3);
  await page.answer({ type: 'files', changed: true, files: generated });
  expect(dialog()!.hasAttribute('open')).toBe(false);
  expect(focused()).toBe('Continue in Metamodel Studio');

  // The documents are shown as chosen files are, and the same notice and confirmation come before anything is sent.
  const form = panel().querySelector('form')!;
  expect(form.textContent).toContain('These documents were made in Metamodel Studio. Continue there to change them.');
  expect([...form.querySelectorAll('tbody tr th')].map(text)).toEqual(generated.map(file => file.name));
  expect(text(form.querySelector('.law-sets-summary'))).toContain(`${BASE}metamodel#ServiceOperations`);
  expect(said(panel())).toEqual({ status: [], alert: [] });
  expect(button('Clear')).toBeUndefined();
  expect(button('Publish')!.disabled).toBe(true);
  expect(sets.publish).not.toHaveBeenCalled();
  // They wait while another screen is open, as the session does.
  await go('Inventory');
  await go('Administration');
  await vi.waitFor(() => expect([...panel().querySelectorAll('form tbody tr th')].map(text)).toEqual(generated.map(file => file.name)));
  const box = panel().querySelector<HTMLInputElement>('form input[type=checkbox]')!;
  box.checked = true;
  box.dispatchEvent(new Event('change'));
  await settle();

  await click(button('Publish'));
  expect(sets.publish).toHaveBeenCalledTimes(1);
  expect(sets.publish.mock.calls[0]![0].map(({ name, content }) => ({ name, text: content }))).toEqual(generated);
  expect(said(panel()).status).toEqual([`Published at ${BASE}.`]);
  // What the studio made is stored: its session, its frame and the warning about leaving end with that.
  expect(dialog()).toBeNull();
  expect(block()!.querySelector('.law-sets-studio-open')).toBeNull();
  expect(button('New extension')!.disabled).toBe(false);
  expect(panel().querySelector<HTMLInputElement>('input[type=file]')!.disabled).toBe(false);
  expect(root().activeElement).toBe(panel().querySelector('input[type=file]'));
  expect(leavingAsks()).toBe(false);
  // The new set is listed, with its own next revision to edit.
  expect([...panel().querySelectorAll('table')[0]!.querySelectorAll('tbody tr')].map(row => text(row.lastElementChild)))
    .toEqual(['', 'Edit next revision', 'Edit next revision', 'Edit next revision']);
}, 60_000);

it('edits the next revision of a set from the documents the platform keeps (Req 14.2)', async () => {
  const { page, sets, state } = await administration();
  const edit = () => panel().querySelector<HTMLButtonElement>(`button[aria-label="Edit the next revision of the set at ${RISK.namespace} in Metamodel Studio"]`)!;

  // A refusal of the platform is told, and what the account may do is read again.
  state.refuse = refusal(403, 'forbidden');
  await click(edit());
  expect(sets.documents).toHaveBeenCalledWith(RISK_LATER);
  expect(dialog()).toBeNull();
  expect(said(block()!).alert).toEqual(['This account can no longer publish a set for this workspace.']);
  expect(sets.list).toHaveBeenCalledTimes(2);
  state.refuse = refusal(404, 'not_found');
  await click(edit());
  expect(said(block()!).alert).toEqual(['The set is no longer available to this account.']);
  expect(sets.list).toHaveBeenCalledTimes(3);
  state.refuse = refusal(503, 'unavailable');
  await click(edit());
  expect(said(block()!).alert).toEqual(['The platform cannot give the documents of the set now. Try again later.']);
  // What the platform returned was not the listed set: its sentence is shown as text.
  state.refuse = new Error('The platform returned a different <i>metamodel</i> set.');
  await click(edit());
  expect(said(block()!).alert).toEqual(['Metamodel Studio could not be opened. The platform returned a different <i>metamodel</i> set.']);
  expect(block()!.querySelector('[role=alert] i')).toBeNull();
  expect(leavingAsks()).toBe(false);

  await click(edit());
  expect(said(block()!).alert).toEqual([]);
  expect(text(dialog()!.querySelector('h2'))).toBe(`Next revision of ${RISK.namespace}`);
  await page.load();
  // The latest revision's number and its documents, under the names they were stored with.
  expect(page.posted[0]!.input).toMatchObject({
    type: 'metamodel-studio:open', protocol: 1, address: WORKSPACE, revision: { number: 2, documents: generated },
    published: [RISK.namespace, COST.namespace],
  });
  expect(page.posted[0]!.input.base.map(document => document.name)).toEqual(['archimate4-metamodel.ttl', 'archimate4-onto.ttl', 'archimate4-tax.ttl']);

  // The studio refuses a set whose documents it would change beyond the descriptions it writes in its own words. The
  // workspace says so in a sentence of its own, and says that the next revision can still be published from files.
  await page.answer({ type: 'refused', problem: { kind: 'lossy', message: 'Revision 2 cannot be edited here without changing it.',
    missing: { count: 3, examples: [] }, extra: { count: 1, examples: [] } } });
  expect(said(dialog()!)).toEqual({ status: [], alert: ['Metamodel Studio cannot edit this set without changing more than the descriptions '
    + 'it writes in its own words. Other statements it would drop: 3. Other statements it would add: 1. Publish the set\'s next revision '
    + 'from files.'] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(true);
  // Nothing was opened, so closing ends the session, and the focus is back on what opened it.
  await click(button('Close', dialog()!));
  expect(dialog()).toBeNull();
  expect(block()!.querySelector('.law-sets-studio-open')).toBeNull();
  expect(root().activeElement).toBe(edit());
  expect(leavingAsks()).toBe(false);

  // Any other refusal is the studio's own sentence.
  await click(edit());
  const again = studioPage(root());
  await again.load();
  await again.answer({ type: 'refused', problem: { kind: 'base', message: 'The base needs its metamodel manifest.' } });
  expect(said(dialog()!).alert).toEqual(['Metamodel Studio opened nothing: The base needs its metamodel manifest.']);
  await click(button('Close', dialog()!));

  // A revision that opened: the session says which set, and that a later revision was published meanwhile.
  await click(edit());
  const third = studioPage(root());
  await third.load();
  await third.answer({ type: 'ready', baseIri: RISK.namespace, revision: 2, version: '1.0.0', changed: false, problems: [] });
  await third.answer({ type: 'state', changed: true, problems: [] });
  await click(button('Close', dialog()!));
  expect(text(block()!.querySelector('.law-sets-studio-open p'))).toContain(`The next revision of the set at ${RISK.namespace} is open in Metamodel Studio.`);
  expect(block()!.querySelectorAll('.law-sets-studio-open p')).toHaveLength(1);
  state.listed = [...state.listed, set('5', RISK.namespace, 'Risk Metamodel', 3)];
  await click(button('Reload sets'));
  expect(text(block()!.querySelectorAll('.law-sets-studio-open p')[1])).toBe('Revision 3 of this set was published since. What is open follows '
    + 'revision 2: the platform takes its documents only if they keep everything revision 3 defines.');

  // Discarding ends it: the frame goes, and the actions are offered again.
  await click(button('Discard'));
  expect(dialog()).toBeNull();
  expect(block()!.querySelector('.law-sets-studio-open')).toBeNull();
  expect(focused()).toBe('New extension');
  expect(leavingAsks()).toBe(false);
}, 60_000);

it('says when the studio\'s page does not answer, or is not served beside the workspace (Req 14.2)', async () => {
  const turn = () => new Promise<void>(resolve => setImmediate(resolve));
  // A page that answers is given all the time it takes afterwards.
  const answering = await administration();
  await click(button('New extension'));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const target = answering.page.frame()!;
  let port: MessagePort | undefined;
  Object.defineProperty(target, 'contentWindow', { configurable: true, value: {
    postMessage: (_input: unknown, _origin: string, transfer: MessagePort[]) => { port = transfer[0]; },
  } });
  target.dispatchEvent(new Event('load'));
  port!.postMessage({ type: 'ready', baseIri: `${WORKSPACE}extension/1.0/`, revision: null, version: '1.0.0', changed: false, problems: [] });
  for (let at = 0; at < 5; at++) await turn();
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  await settle();
  expect(said(dialog()!)).toEqual({ status: [], alert: [] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(false);
  element!.remove();

  const { page } = await administration();
  await click(button('New extension'));
  // A page that takes the message and never answers.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const frame = page.frame()!;
  Object.defineProperty(frame, 'contentWindow', { configurable: true, value: { postMessage: () => {} } });
  frame.dispatchEvent(new Event('load'));
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  await settle();
  expect(said(dialog()!)).toEqual({ status: [], alert: ['Metamodel Studio could not start.'] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(true);
  // Nothing was made there: closing ends the session.
  await click(button('Close', dialog()!));
  expect(dialog()).toBeNull();
  expect(leavingAsks()).toBe(false);
  element!.remove();

  // A page on another origin is not framed: the message that opens it would leave the workspace's origin.
  await administration(hosted(), 'https://cdn.example.test/workspace/');
  await click(button('New extension'));
  expect(dialog()!.hasAttribute('open')).toBe(true);
  expect(dialog()!.querySelector('iframe')).toBeNull();
  expect(said(dialog()!)).toEqual({ status: [], alert: ['Serve Metamodel Studio from the workspace host to make an extension here.'] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(true);
  await click(button('Close', dialog()!));
  expect(dialog()).toBeNull();
}, 60_000);

it('keeps a session of the studio with the workspace\'s address, not with the open version (Req 14.2)', async () => {
  const { opened, sets, source, state } = hosted();
  const session = useSessionStore(createPinia());
  try {
    await session.start(source);
    await session.loadMetamodelSets();
    expect(session.extensionBases).toEqual([{ iri: ARCHIMATE, label: 'ArchiMate 4.0 Metamodel', version: '4.0' }]);
    expect(session.readsSetDocuments).toBe(true);
    expect(session.studioEdit).toBeUndefined();

    // Only a language the open model declares, and only the latest revision at an address.
    expect(await session.startStudioEdit('https://meta.linked.archi/archimate3/metamodel#ArchiMate3')).toEqual({ outcome: 'failed' });
    expect(await session.startStudioEdit(ARCHIMATE, RISK)).toEqual({ outcome: 'failed' });
    expect(sets.documents).not.toHaveBeenCalled();
    expect(session.studioEditOpen).toBe(false);

    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'open' });
    const first = session.studioEdit!;
    expect(first).toMatchObject({ shown: true, input: { address: WORKSPACE } });
    expect(first.set).toBeUndefined();
    // One session at a time: the platform is not asked for another set's documents meanwhile.
    expect(await session.startStudioEdit(ARCHIMATE, COST)).toEqual({ outcome: 'failed' });
    expect(session.studioEdit).toBe(first);
    expect(sets.documents).not.toHaveBeenCalled();

    // Closed with nothing made, it has nothing to keep. A call for a session that has ended changes no other.
    session.hideStudioEdit(first.id, false);
    expect(session.studioEdit).toBeUndefined();
    expect(await session.startStudioEdit(ARCHIMATE, COST)).toEqual({ outcome: 'open' });
    const second = session.studioEdit!;
    expect(second.id).not.toBe(first.id);
    expect(second.set).toBe(COST);
    session.hideStudioEdit(first.id, true);
    session.takeStudioFiles(first.id, generated);
    expect(session.studioEdit).toBe(second);

    // Closed with changes, it goes on; with documents taken, it goes on whatever the studio says of changes.
    session.hideStudioEdit(second.id, true);
    expect(session.studioEdit).toMatchObject({ id: second.id, shown: false });
    session.showStudioEdit();
    session.takeStudioFiles(second.id, generated);
    expect(session.studioEdit).toMatchObject({ id: second.id, shown: false, files: generated });
    session.showStudioEdit();
    session.hideStudioEdit(second.id, false);
    expect(session.studioEdit).toMatchObject({ id: second.id, shown: false, files: generated });
    expect(session.studioEditOpen).toBe(true);

    // A newer version of the model is another model to the session: what the studio holds is for the workspace.
    state.version = 'second';
    await session.refreshVersion();
    expect(session.openModel).toBe(opened[1]);
    expect(session.metamodelSets).toBeUndefined();
    expect(session.studioEdit).toMatchObject({ id: second.id, files: generated });
    await session.loadMetamodelSets();
    expect(session.studioEdit).toMatchObject({ id: second.id, files: generated });

    // Under another address its documents could not be published: the session ends with the list that says so.
    state.namespace = 'https://platform.qualification.example.org/meta/acme/other/';
    await session.loadMetamodelSets();
    expect(session.studioEdit).toBeUndefined();
    expect(session.studioEditOpen).toBe(false);

    // An account the list lets publish nothing opens no studio, nor does one whose workspace has no address.
    state.namespace = WORKSPACE;
    state.publish = false;
    await session.loadMetamodelSets();
    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'forbidden' });
    state.publish = true;
    state.namespace = undefined;
    await session.loadMetamodelSets();
    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'forbidden' });
    expect(session.studioEdit).toBeUndefined();

    // Documents that arrive once another version is open were read for a list that is no longer shown: they open
    // nothing, and the next request is made from the list of the open version.
    state.namespace = WORKSPACE;
    await session.loadMetamodelSets();
    let hand!: (documents: readonly SetDocument[]) => void;
    sets.documents.mockImplementationOnce(() => new Promise(resolve => { hand = resolve; }));
    const late = session.startStudioEdit(ARCHIMATE, COST);
    await settle();
    expect(session.metamodelSetBusy).toBe(true);
    state.version = 'third';
    await session.refreshVersion();
    hand(stored);
    expect(await late).toEqual({ outcome: 'failed' });
    expect(session.studioEdit).toBeUndefined();
    await session.loadMetamodelSets();
    expect(session.metamodelSetBusy).toBe(false);

    // It ends too when the platform no longer names the workspace's sets for the account.
    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'open' });
    // A list the platform refuses has the account's access read again: here it names the sets no more.
    state.lists = false;
    sets.list.mockRejectedValueOnce(refusal(403, 'forbidden'));
    await session.loadMetamodelSets();
    expect(session.listsMetamodelSets).toBe(false);
    expect(session.studioEdit).toBeUndefined();
    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'forbidden' });
  } finally {
    await session.stop();
  }
  expect(session.studioEdit).toBeUndefined();
}, 60_000);

it('offers a language of the installation to extend, not the set the open model is on (Req 14.2)', async () => {
  const given = hosted();
  given.state.onSet = true;
  const session = useSessionStore(createPinia());
  try {
    await session.start(given.source);
    await session.loadMetamodelSets();
    // The model declares both, and Administration lists both: the platform reads a set beside its own languages
    // alone, so an extension of the set would not load there.
    expect(session.metamodelInventory.map(entry => [entry.iri, entry.status])).toEqual([[ARCHIMATE, 'loaded'], [EXTENSION, 'loaded']]);
    expect(session.extensionBases).toEqual([{ iri: ARCHIMATE, label: 'ArchiMate 4.0 Metamodel', version: '4.0' }]);
    expect(await session.startStudioEdit(EXTENSION)).toEqual({ outcome: 'failed' });
    expect(session.studioEdit).toBeUndefined();
  } finally {
    await session.stop();
  }
}, 60_000);

it('shows the studio\'s documents under each version of the model that is opened, and drops them with the session (Req 14.5)', async () => {
  const { end, host, session, sets, state } = await section();
  try {
    const names = () => [...host.querySelectorAll('form tbody tr th')].map(text);
    const box = () => host.querySelector<HTMLInputElement>('form input[type=checkbox]')!;
    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'open' });
    session.takeStudioFiles(session.studioEdit!.id, generated);
    await settle();
    expect(names()).toEqual(generated.map(file => file.name));
    box().checked = true;
    box().dispatchEvent(new Event('change'));
    await settle();
    expect(button('Publish', host)!.disabled).toBe(false);

    // A newer version of the model: its list is read, and the documents wait under it, to be confirmed again.
    state.version = 'second';
    await session.refreshVersion();
    await settle();
    expect(sets.list).toHaveBeenCalledTimes(2);
    expect(names()).toEqual(generated.map(file => file.name));
    expect(host.textContent).toContain('These documents were made in Metamodel Studio.');
    expect(box().checked).toBe(false);
    expect(button('Publish', host)!.disabled).toBe(true);
    expect(button('Continue in Metamodel Studio', host)!.disabled).toBe(false);

    // Other documents from the studio replace the ones shown, and are confirmed anew.
    box().checked = true;
    box().dispatchEvent(new Event('change'));
    await settle();
    expect(button('Publish', host)!.disabled).toBe(false);
    session.showStudioEdit();
    await settle();
    const fewer = generated.filter(file => !file.name.endsWith('-notation.ttl'));
    session.takeStudioFiles(session.studioEdit!.id, fewer);
    await settle();
    expect(names()).toEqual(fewer.map(file => file.name));
    expect(box().checked).toBe(false);
    expect(button('Publish', host)!.disabled).toBe(true);

    // Under another address the session ends, and its documents go with it: files are chosen again.
    state.namespace = 'https://platform.qualification.example.org/meta/acme/other/';
    button('Reload sets', host)!.click();
    await settle();
    expect(session.studioEdit).toBeUndefined();
    expect(names()).toEqual([]);
    expect(host.querySelector('.law-sets-studio-open')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[type=file]')!.disabled).toBe(false);
  } finally {
    await end();
  }
}, 60_000);

it('tells a failure to open for the model it was asked on, and keeps a session in reach while the list is not (Req 14.2)', async () => {
  const { end, host, session, sets, state } = await section();
  try {
    state.refuse = refusal(503, 'unavailable');
    button('Edit next revision', host)!.click();
    await settle();
    expect(said(host).alert).toEqual(['The platform cannot give the documents of the set now. Try again later.']);
    // A newer version is another model, with a list of its own: what was asked of the one before is not told on it.
    state.version = 'second';
    await session.refreshVersion();
    await settle();
    expect(button('New extension', host)!.disabled).toBe(false);
    expect(said(host).alert).toEqual([]);

    // A list that cannot be read offers nothing new. What is open in the studio is still continued or discarded
    // here: no other place does either.
    expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'open' });
    session.hideStudioEdit(session.studioEdit!.id, true);
    sets.list.mockRejectedValueOnce(new Error('The platform does not answer.'));
    await session.loadMetamodelSets();
    await settle();
    expect(host.querySelector('table')).toBeNull();
    expect(button('New extension', host)).toBeUndefined();
    expect(text(host.querySelector('.law-sets-studio-open p'))).toContain('A new extension is open in Metamodel Studio.');
    expect(button('Continue in Metamodel Studio', host)!.disabled).toBe(false);
    expect(button('Discard', host)!.disabled).toBe(false);
    button('Discard', host)!.click();
    await settle();
    expect(session.studioEdit).toBeUndefined();
    expect(host.querySelector('.law-sets-studio')).toBeNull();
  } finally {
    await end();
  }
}, 60_000);

it('gives another session another frame, however soon it follows the one before (Req 14.2)', async () => {
  const { page } = await administration();
  await click(button('New extension'));
  await page.load();
  await page.answer({ type: 'ready', baseIri: `${WORKSPACE}extension/1.0/`, revision: null, version: '1.0.0', changed: true, problems: [] });
  const frame = page.frame()!;
  expect(button('Use these documents', dialog()!)!.disabled).toBe(false);

  // The store of the workspace on the page. A session ends and another starts before the screen is drawn again:
  // what the first page answered says nothing of the second.
  const session = useSessionStore(getActivePinia());
  session.endStudioEdit();
  expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'open' });
  await settle();
  const next = studioPage(root());
  expect(next.frame()).not.toBe(frame);
  expect(frame.isConnected).toBe(false);
  expect(dialog()!.hasAttribute('open')).toBe(true);
  expect(said(dialog()!)).toEqual({ status: ['Opening Metamodel Studio…'], alert: [] });
  expect(button('Use these documents', dialog()!)!.disabled).toBe(true);
  // The new page gets the message that opens it: the first one went to the page before.
  await next.load();
  expect(next.posted).toHaveLength(1);
  expect(next.posted[0]!.input).toMatchObject({ type: 'metamodel-studio:open', address: WORKSPACE });
}, 60_000);

it('ends a session of the studio with the workspace (Req 14.2)', async () => {
  const { source } = hosted();
  const session = useSessionStore(createPinia());
  await session.start(source);
  await session.loadMetamodelSets();
  expect(await session.startStudioEdit(ARCHIMATE)).toEqual({ outcome: 'open' });
  expect(session.studioEditOpen).toBe(true);
  await session.stop();
  expect(session.studioEdit).toBeUndefined();
  expect(session.studioEditOpen).toBe(false);
}, 60_000);
