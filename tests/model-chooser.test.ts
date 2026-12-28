import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
// Importing the package defines the <la-workspace> element.
import '@linked.archi/workspace';
import type { LaWorkspaceElement, WorkspaceConfig, WorkspaceModels } from '@linked.archi/workspace';
import { createStubSource } from '@linked.archi/workspace/testing';
import type { ModelSource } from '../src/sources/model-source';
import { useSessionStore } from '../src/stores/session';

// Tests for the list of models behind the model's name in the top bar (Req 4.6, WD-92). The source says which models
// the account can open, and the host says at which address each of them opens.
const WORKSPACES: readonly WorkspaceModels[] = [
  { id: 'shop-architecture', name: 'Shop architecture', models: [
    { id: 'web', label: 'Web shop' },
    { id: 'demo', label: 'An earlier name', current: true },
    { id: 'b-crm', label: 'Customer management' },
    { id: 'a-crm', label: 'Customer management' },
    { id: 'imported' },
  ] },
  { id: 'back-office', name: 'Back office', models: [{ id: 'ledger', label: 'Ledger' }] },
];
const modelAddress = ({ id, workspaceId }: { readonly id: string; readonly workspaceId: string }) => `/ea/${workspaceId}/?model=${id}`;

/** Creates a source with the stub's one model that also lists other models, as `modelChoices` answers them. */
function listing(modelChoices: () => Promise<readonly WorkspaceModels[]> = async () => WORKSPACES): ModelSource {
  return { ...createStubSource(), modelChoices };
}
/** Waits until pending promises, the router's navigation and Vue's rendering have run. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setTimeout(resolve));
}

let element: LaWorkspaceElement | undefined;
/** Adds a workspace with this configuration to the page and returns its shadow root. */
async function workspace(config: WorkspaceConfig): Promise<ShadowRoot> {
  element?.remove();
  element = document.createElement('la-workspace') as LaWorkspaceElement;
  element.config = config;
  document.body.append(element);
  await settle();
  return element.shadowRoot!;
}
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const trigger = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('.law-topbar .law-models-trigger');
const dialog = (root: ShadowRoot) => root.querySelector<HTMLDialogElement>('.law-models-dialog')!;
const button = (root: ShadowRoot, name: string) => [...dialog(root).querySelectorAll('button')].find(item => text(item) === name)!;
const links = (root: ShadowRoot) => [...dialog(root).querySelectorAll('a')];
const search = (root: ShadowRoot) => dialog(root).querySelector('input');
/** The list as it is shown: each workspace's name with its entries, an entry being the texts in it. */
const shown = (root: ShadowRoot) => [...dialog(root).querySelectorAll('ul')].map(list => ({
  workspace: text(root.getElementById(list.getAttribute('aria-labelledby')!)),
  models: [...list.querySelectorAll('li')].map(item => [...item.querySelectorAll('a > *')].map(text)),
}));
async function press(target: HTMLButtonElement | null | undefined): Promise<void> {
  expect(target).toBeTruthy();
  target!.focus();
  target!.click();
  await settle();
}
async function type(field: HTMLInputElement, value: string): Promise<void> {
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await settle();
}

beforeEach(() => {
  // jsdom has no modal dialogs. These two do what the tests need of a browser's: they open and close the dialog, and
  // closing sends the event.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});
afterEach(async () => {
  element?.remove();
  element = undefined;
  document.body.replaceChildren();
  await settle();
});

it('shows the model\'s name as a text, unless the source lists models and the host gives their addresses (Req 4.6)', async () => {
  let name: string | undefined;
  for (const config of [{ source: createStubSource() }, { source: createStubSource(), modelAddress }, { source: listing() }]) {
    const root = await workspace(config);
    name = text(root.querySelector('.law-topbar .law-chip--model'));
    expect(name).toMatch(/ · stub$/);
    expect(trigger(root)).toBeNull();
    expect(root.querySelector('.law-models-dialog')).toBeNull();
  }

  const root = await workspace({ source: listing(), modelAddress });
  expect(root.querySelector('.law-topbar .law-chip--model')).toBeNull();
  expect(text(trigger(root)!.querySelector('.law-models-trigger-text'))).toBe(name);
  expect(trigger(root)!.title).toBe('Open another model');
});

it('lists the models by workspace when the name is chosen, each with a link to the address that the host gives (Req 4.6)', async () => {
  const modelChoices = vi.fn(async () => WORKSPACES);
  const root = await workspace({ source: listing(modelChoices), modelAddress });
  expect(modelChoices).not.toHaveBeenCalled();

  await press(trigger(root));
  expect(modelChoices).toHaveBeenCalledOnce();
  expect(dialog(root).open).toBe(true);
  expect(text(root.getElementById(dialog(root).getAttribute('aria-labelledby')!))).toBe('Models');
  // Both levels are sorted by name. The open model has the name that the top bar shows, and a model whose name the
  // source does not know has its identifier.
  const open = text(root.querySelector('.law-models-trigger-text'))!.replace(' · stub', '');
  const entries = [
    [open, 'Open now', 'demo'], ['Customer management', 'a-crm'], ['Customer management', 'b-crm'], ['imported'], ['Web shop', 'web'],
  ].sort((a, b) => a[0].localeCompare(b[0]));
  expect(shown(root)).toEqual([
    { workspace: 'Back office', models: [['Ledger', 'ledger']] },
    { workspace: 'Shop architecture', models: entries },
  ]);
  expect(Object.fromEntries(links(root).map(link => [new URL(link.href).searchParams.get('model'), link.getAttribute('href')]))).toEqual(
    Object.fromEntries(WORKSPACES.flatMap(({ id, models }) => models.map(model => [model.id, new URL(`/ea/${id}/?model=${model.id}`, document.baseURI).href]))));
  expect(links(root).filter(link => link.getAttribute('aria-current') === 'page').map(link => text(link.querySelector('small')))).toEqual(['demo']);
  expect(search(root)).toBeNull();

  // Closing gives the focus back to the name. Opening the list again reads it again.
  await press(button(root, 'Close'));
  expect(dialog(root).open).toBe(false);
  expect(root.activeElement).toBe(trigger(root));
  await press(trigger(root));
  expect(modelChoices).toHaveBeenCalledTimes(2);
});

it('closes the list when the open model is chosen, and leaves every other choice to the browser (Req 4.6)', async () => {
  const root = await workspace({ source: listing(), modelAddress });
  await press(trigger(root));
  const link = (id: string) => links(root).find(item => new URL(item.href).searchParams.get('model') === id)!;
  /** Clicks a link and returns whether the browser was left to follow it. The page itself never does. */
  const follows = async (id: string, keys: MouseEventInit = {}) => {
    let followed = true;
    document.addEventListener('click', event => { followed = !event.defaultPrevented; event.preventDefault(); }, { once: true });
    link(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...keys }));
    await settle();
    return followed;
  };

  expect(await follows('web')).toBe(true);
  expect(dialog(root).open).toBe(true);
  expect(await follows('demo', { metaKey: true })).toBe(true);
  expect(await follows('demo', { ctrlKey: true })).toBe(true);
  expect(dialog(root).open).toBe(true);
  expect(await follows('demo')).toBe(false);
  expect(dialog(root).open).toBe(false);
});

it('has a search field for more than ten models, which looks in names and identifiers (Req 4.6)', async () => {
  const models = Array.from({ length: 10 }, (_, index) => ({ id: `model-${index}`, label: `Region ${index}` }));
  const others = [{ id: 'back-office', name: 'Back office', models: [{ id: 'ledger', label: 'Main LEDGER' }] }];
  const regions = { id: 'regions', name: 'Regions', models };
  const answer = vi.fn(async (): Promise<readonly WorkspaceModels[]> => [regions]);
  const root = await workspace({ source: listing(answer), modelAddress });
  await press(trigger(root));
  expect(links(root)).toHaveLength(10);
  expect(search(root)).toBeNull();
  await press(button(root, 'Close'));

  answer.mockResolvedValue([regions, ...others]);
  await press(trigger(root));
  const status = () => text(dialog(root).querySelector('[role=status]'));
  expect(links(root)).toHaveLength(11);
  expect(search(root)!.getAttribute('aria-label')).toBe('Search models');
  expect(status()).toBe('');
  await type(search(root)!, ' ledger ');
  expect(shown(root)).toEqual([{ workspace: 'Back office', models: [['Main LEDGER', 'ledger']] }]);
  expect(status()).toBe('Showing 1 of 11');
  await type(search(root)!, 'MODEL-7');
  expect(shown(root)).toEqual([{ workspace: 'Regions', models: [['Region 7', 'model-7']] }]);
  await type(search(root)!, 'warehouse');
  expect(shown(root)).toEqual([]);
  expect(status()).toBe('No matching models.');

  // The search starts empty the next time.
  await press(button(root, 'Close'));
  await press(trigger(root));
  expect(search(root)!.value).toBe('');
  expect(links(root)).toHaveLength(11);
});

it('says why the list cannot be read, and reads it again on request (Req 4.6)', async () => {
  let finish!: (models: readonly WorkspaceModels[]) => void;
  const modelChoices = vi.fn<() => Promise<readonly WorkspaceModels[]>>()
    .mockRejectedValueOnce(new Error('The platform returned HTTP 503.'))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const root = await workspace({ source: listing(modelChoices), modelAddress });
  const status = () => text(dialog(root).querySelector('[role=status]'));
  const alert = () => dialog(root).querySelector('[role=alert]');
  await press(trigger(root));
  expect(text(alert()!.querySelector('p'))).toBe('The list of models could not be read. The platform returned HTTP 503.');
  expect(links(root)).toEqual([]);
  expect(status()).toBe('');

  // The button is gone while the list is read, so the focus is on Close.
  await press(button(root, 'Try again'));
  expect(alert()).toBeNull();
  expect(status()).toBe('Reading the models…');
  expect(root.activeElement).toBe(button(root, 'Close'));
  finish([]);
  await settle();
  expect(status()).toBe('There is no model that your account can open.');
});

it('lists a model without a link when the host gives no web address for it (Req 4.6, 16.1)', async () => {
  const addresses: Record<string, () => unknown> = {
    web: () => 'javascript:alert(1)', imported: () => { throw new Error('no page'); }, ledger: () => ' ',
    'a-crm': () => undefined, 'b-crm': () => 'https://elsewhere.example.test/crm',
  };
  const root = await workspace({
    source: listing(), modelAddress: ({ id }) => (addresses[id] ?? (() => '/ea/'))() as string,
  });
  await press(trigger(root));
  expect(links(root)).toHaveLength(6);
  expect(links(root).filter(link => link.hasAttribute('href')).map(link => link.href).sort()).toEqual(
    [new URL('/ea/', document.baseURI).href, 'https://elsewhere.example.test/crm'].sort());
});

it('offers the list also when the model could not be opened, with that model as one to open (Req 4.6)', async () => {
  const root = await workspace({
    source: { ...listing(), open: async () => { throw new Error('The model store is not available.'); } }, modelAddress,
  });
  expect(text(root.querySelector('.law-screen [role=alert]'))).toBe('The model store is not available.');
  expect(text(root.querySelector('.law-models-trigger-text'))).toBe('No model open');
  await press(trigger(root));
  expect(shown(root)[1].models).toContainEqual(['An earlier name', 'demo']);
  expect(links(root).some(link => link.hasAttribute('aria-current'))).toBe(false);
});

it('keeps the latest of two readings, whichever answer comes last, and none after the workspace has stopped (Req 2.7)', async () => {
  const answers: ((models: readonly WorkspaceModels[]) => void)[] = [];
  const session = useSessionStore(createPinia());
  await session.start(listing(() => new Promise(resolve => { answers.push(resolve); })));
  expect(session.offersModelChoices).toBe(true);
  const [first, second] = [session.loadModelChoices(), session.loadModelChoices()];
  answers[1]([WORKSPACES[1]]);
  await second;
  answers[0](WORKSPACES);
  await first;
  expect(session.modelChoices).toEqual([WORKSPACES[1]]);
  expect(session.modelChoicesStatus).toBe('ready');

  const third = session.loadModelChoices();
  expect(session.modelChoices).toEqual([]);
  await session.stop();
  answers[2](WORKSPACES);
  await third;
  expect(session.modelChoices).toEqual([]);
  expect(session.modelChoicesStatus).toBe('idle');

  // A source without the method has no list to read.
  const other = useSessionStore(createPinia());
  await other.start(createStubSource());
  expect(other.offersModelChoices).toBe(false);
  await other.loadModelChoices();
  expect(other.modelChoicesStatus).toBe('idle');
  await other.stop();
});
