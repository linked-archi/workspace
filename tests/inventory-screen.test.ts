import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createPinia, type Pinia } from 'pinia';
import { createApp, nextTick, type App, type Component } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig } from '../src/config';
import InventoryActiveFilters from '../src/features/inventory/InventoryActiveFilters.vue';
import InventoryScreen from '../src/features/inventory/InventoryScreen.vue';
import { createTranslator } from '../src/i18n';
import { LocalModelSource } from '../src/sources/local-source';
import { STUB_ROWS } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';
import { EDITOR, VIEWER, actor, listed, searchServer, searchSession, searchSource, type SearchAccount } from './search-server';

// The searches of Inventory on its screen (Req 6.7, WD-97): the address of the screen and the open search follow
// each other, and the filters that find nothing are marked.

const GONE = 'This search does not exist, or it is not shared with you.';
const inventory = (search: string) => ({ kind: 'inventory', version: 1, search, columns: { order: ['name', 'type'] } });
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
});

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** Mounts a component of Inventory in a page whose address is `path`. */
async function mount(component: Component, pinia: Pinia, path: string) {
  const empty = { render: () => null };
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', name: 'home', component: empty }, { path: '/inventory', name: 'inventory', component: empty },
    { path: '/element', name: 'element', component: empty },
  ] });
  await router.push(path);
  mounted = createApp(component);
  mounted.use(pinia);
  mounted.use(router);
  mounted.provide(WorkspaceKey, {
    config: resolveConfig({ locale: 'en', routing: { mode: 'hash' } }, {}), t: createTranslator('en'), emit: () => {},
  });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  return { root, router };
}

/** The screen of Inventory for an account of a platform that keeps searches, in a page whose address is `path`. */
async function screen(account: SearchAccount, path = '/inventory', platform?: Parameters<typeof searchSession>[1]) {
  const { pinia, session } = await searchSession(account, platform);
  stop = () => session.stop();
  const { root, router } = await mount(InventoryScreen, pinia, path);
  return {
    router, session,
    address: () => router.currentRoute.value.fullPath,
    button: () => root.querySelector<HTMLButtonElement>('.law-inventory-search-button'),
    notice: () => text(root.querySelector('.law-inventory-search-notice span')),
  };
}

function ada() {
  return searchServer().account(actor('a'), 'Ada Example', EDITOR);
}

/** Ada, who shares searches, and Ben, who reads the same model. */
function adaAndBen() {
  const server = searchServer();
  return { ada: server.account(actor('a'), 'Ada Example', EDITOR), ben: server.account(actor('b'), 'Ben Example', VIEWER) };
}

describe('the address of Inventory and the open search', () => {
  it('opens the search that the address names, and names no search once the search is closed', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    const { address, button, notice, session } = await screen(account, `/inventory?search=${orders.id}`);

    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(session.search).toBe('order');
    expect(text(button())).toBe('Search: Orders');
    expect(notice()).toBe('');

    session.closeInventorySearch(true);
    await settle();
    expect(address()).toBe('/inventory');
    expect(text(button())).toBe('Searches');
  });

  it('opens no search from an address where the page keeps the searches, because such a search has no address', async () => {
    const { address, notice, router, session } = await screen(searchServer().account(actor('d'), undefined, undefined));
    session.search = 'order';
    expect(await session.saveInventorySearchAs('Orders')).toBe('done');
    const { id } = session.inventorySearches[0];
    await settle();
    // The page keeps the search, so the address of the screen does not name it.
    expect(address()).toBe('/inventory');
    session.closeInventorySearch(true);

    await router.push(`/inventory?search=${id}`);
    await settle();
    expect(notice()).toBe(GONE);
    expect(session.activeInventorySearch).toBeUndefined();
    expect(session.search).toBe('');
    expect(address()).toBe('/inventory');
  });

  it('removes the notice about a search that was not opened when a search is opened', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    const { address, notice, session } = await screen(account, '/inventory?search=00000000-0000-4000-8000-000000000000');
    expect(notice()).toBe(GONE);
    expect(address()).toBe('/inventory');

    expect(await session.openInventorySearch(orders.id)).toBe('done');
    await settle();
    expect(notice()).toBe('');
    expect(address()).toBe(`/inventory?search=${orders.id}`);
  });

  it('removes the notice about a search that was not opened when the model is opened again', async () => {
    const { notice, session } = await screen(ada(), '/inventory?search=00000000-0000-4000-8000-000000000000');
    expect(notice()).toBe(GONE);

    const before = session.openModel;
    await session.refreshVersion();
    await settle();
    expect(session.openModel).not.toBe(before);
    expect(notice()).toBe('');
  });

  it('opens the search of the address again after the model was opened again', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    const { address, button, session } = await screen(account, `/inventory?search=${orders.id}`);
    expect(session.activeInventorySearch?.id).toBe(orders.id);

    // The platform takes its time to answer with the searches of the model that is opened again.
    const read = account.searches.list.getMockImplementation()!;
    let answer!: () => void;
    const asked = new Promise<void>(resolve => { answer = resolve; });
    account.searches.list.mockImplementationOnce(async () => { await asked; return read(); });
    const before = session.openModel;
    await session.refreshVersion();
    await settle();
    expect(session.openModel).not.toBe(before);
    expect(session.inventorySearchesStatus).toBe('loading');
    expect(session.activeInventorySearch).toBeUndefined();
    // No search is open while the searches are read, and the address still names the one to open.
    expect(address()).toBe(`/inventory?search=${orders.id}`);

    answer();
    await settle();
    expect(address()).toBe(`/inventory?search=${orders.id}`);
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(session.search).toBe('order');
    expect(text(button())).toBe('Search: Orders');
  });

  it('opens with the search that the account chose, and not for an address that asks for the findings', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    await account.searches.mark(orders.id, 'opensFirst', true);
    const plain = await screen(account);
    expect(plain.session.activeInventorySearch?.id).toBe(orders.id);
    expect(plain.address()).toBe(`/inventory?search=${orders.id}`);
    mounted?.unmount();
    await stop?.();

    // This model has no validation report, so the address sets no filter. It still asks for something else.
    const findings = await screen(account, '/inventory?findings=1');
    expect(findings.session.findingsOnly).toBe(false);
    expect(findings.session.activeInventorySearch).toBeUndefined();
    expect(text(findings.button())).toBe('Searches');
    expect(findings.notice()).toBe('');
  });

  it('drops the type of the address when a search is opened, so that the type does not replace its filters', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    const type = STUB_ROWS[0].type;
    const { address, button, session } = await screen(account, `/inventory?type=${encodeURIComponent(type)}`);
    expect(session.selectedTypes).toEqual([type]);
    expect(session.activeInventorySearch).toBeUndefined();

    expect(await session.openInventorySearch(orders.id)).toBe('done');
    await settle();
    expect(address()).toBe(`/inventory?search=${orders.id}`);
    expect(session.selectedTypes).toEqual([]);
    expect(session.search).toBe('order');
    expect(text(button())).toBe('Search: Orders');
  });

  it('opens a search from its address that was shared after the page read the list', async () => {
    const { ada, ben } = adaAndBen();
    const { address, button, notice, router, session } = await screen(ben);
    expect(session.inventorySearches).toEqual([]);

    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    await router.push(`/inventory?search=${orders.id}`);
    await settle();
    expect(notice()).toBe('');
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(text(button())).toBe('Search: Orders');
    expect(address()).toBe(`/inventory?search=${orders.id}`);
  });

  it('opens a search from its address as it is now, and not as the page last read it', async () => {
    const { ada, ben } = adaAndBen();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const { router, session } = await screen(ben);
    expect(session.inventorySearches.map(search => search.name)).toEqual(['Orders']);

    await ada.searches.change(orders.id, orders.revision, { definition: inventory('invoice') });
    await router.push(`/inventory?search=${orders.id}`);
    await settle();
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(session.search).toBe('invoice');
  });

  it('reads the list again for a screen that is shown at the address of a search after the model was opened', async () => {
    const { ada, ben } = adaAndBen();
    const { pinia, session } = await searchSession(ben);
    stop = () => session.stop();
    // The person was on another screen when the search was shared, and then follows its address.
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const { root } = await mount(InventoryScreen, pinia, `/inventory?search=${orders.id}`);
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(text(root.querySelector('.law-inventory-search-notice span'))).toBe('');
  });

  it('reads the list once for a page that is opened at the address of a search', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    const pinia = createPinia();
    const session = useSessionStore(pinia);
    stop = () => session.stop();
    // As in a page that is loaded at the address: the screen is there before the model is open.
    await mount(InventoryScreen, pinia, `/inventory?search=${orders.id}`);
    await session.start(searchSource(account).source);
    await listed(session);
    await settle();
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(account.searches.list).toHaveBeenCalledTimes(1);
  });

  it('keeps the address of a search while the list is read for it, also when the open search leaves the list', async () => {
    const { ada, ben } = adaAndBen();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const { address, button, notice, router, session } = await screen(ben, `/inventory?search=${orders.id}`);
    expect(session.activeInventorySearch?.id).toBe(orders.id);

    // Ada stops sharing the search that Ben has open, shares another one, and sends its address.
    await ada.searches.change(orders.id, (await ada.searches.list())[0]!.revision, { shared: false });
    const invoices = await ada.searches.add({ name: 'Invoices', definition: inventory('invoice'), shared: true });
    await router.push(`/inventory?search=${invoices.id}`);
    await settle();
    expect(session.activeInventorySearch?.id).toBe(invoices.id);
    expect(address()).toBe(`/inventory?search=${invoices.id}`);
    expect(text(button())).toBe('Search: Invoices');
    expect(notice()).toBe('');
  });

  it('keeps the address of a search while the list is read for it, when the open search is closed meanwhile', async () => {
    const { ada, ben } = adaAndBen();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const invoices = await ada.searches.add({ name: 'Invoices', definition: inventory('invoice'), shared: true });
    const { address, button, router, session } = await screen(ben, `/inventory?search=${orders.id}`);
    expect(session.activeInventorySearch?.id).toBe(orders.id);

    // The platform takes its time to answer with the list that is read for the address.
    const read = ben.searches.list.getMockImplementation()!;
    let answer!: () => void;
    const asked = new Promise<void>(resolve => { answer = resolve; });
    ben.searches.list.mockImplementationOnce(async () => { await asked; return read(); });
    await router.push(`/inventory?search=${invoices.id}`);
    await settle();
    session.closeInventorySearch(true);
    await settle();
    // No search is open, and the address still names the one that is to be opened.
    expect(session.activeInventorySearch).toBeUndefined();
    expect(address()).toBe(`/inventory?search=${invoices.id}`);

    answer();
    await settle();
    expect(session.activeInventorySearch?.id).toBe(invoices.id);
    expect(address()).toBe(`/inventory?search=${invoices.id}`);
    expect(text(button())).toBe('Search: Invoices');
  });

  it('reads the list again for an address that names no search of the list, and then says that there is none', async () => {
    const account = ada();
    const { address, notice, router } = await screen(account);
    await router.push('/inventory?search=00000000-0000-4000-8000-000000000000');
    await settle();
    expect(account.searches.list).toHaveBeenCalledTimes(2);
    expect(notice()).toBe(GONE);
    expect(address()).toBe('/inventory');
  });

  it('opens the search of the later address when the address changes while the list is read', async () => {
    const { ada, ben } = adaAndBen();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const invoices = await ada.searches.add({ name: 'Invoices', definition: inventory('invoice'), shared: true });
    const { address, router, session } = await screen(ben);

    // The platform takes its time to answer with the list that is read for the first address.
    const read = ben.searches.list.getMockImplementation()!;
    let answer!: () => void;
    const asked = new Promise<void>(resolve => { answer = resolve; });
    ben.searches.list.mockImplementationOnce(async () => { await asked; return read(); });
    await router.push(`/inventory?search=${orders.id}`);
    await settle();
    expect(session.activeInventorySearch).toBeUndefined();
    expect(address()).toBe(`/inventory?search=${orders.id}`);

    await router.push(`/inventory?search=${invoices.id}`);
    await settle();
    expect(session.activeInventorySearch?.id).toBe(invoices.id);
    answer();
    await settle();
    expect(session.activeInventorySearch?.id).toBe(invoices.id);
    expect(address()).toBe(`/inventory?search=${invoices.id}`);
  });

  it('opens the search of the address also when the panel reads the list while the list is read for the address', async () => {
    const { ada, ben } = adaAndBen();
    const { address, notice, router, session } = await screen(ben);
    const read = ben.searches.list.getMockImplementation()!;
    // The list that is read for the address is answered late, with the state from before Ada shared the search.
    const earlier = await read();
    let answer!: () => void;
    ben.searches.list.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(earlier); }));
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    await router.push(`/inventory?search=${orders.id}`);
    await settle();

    // The panel is shown meanwhile and reads the list as well. Its reading replaces the one for the address.
    let later!: () => void;
    ben.searches.list.mockImplementationOnce(() => new Promise(resolve => { later = () => resolve(read()); }));
    void session.loadInventorySearches();
    answer();
    await settle();
    expect(session.activeInventorySearch).toBeUndefined();
    expect(notice()).toBe('');
    expect(address()).toBe(`/inventory?search=${orders.id}`);

    later();
    await settle();
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(notice()).toBe('');
    expect(address()).toBe(`/inventory?search=${orders.id}`);
  });

  it('opens the search of the address once a change has ended that was sent while the list was read', async () => {
    const { ada, ben } = adaAndBen();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const invoices = await ada.searches.add({ name: 'Invoices', definition: inventory('invoice'), shared: true });
    const { address, notice, router, session } = await screen(ben);
    const read = ben.searches.list.getMockImplementation()!;
    const mark = ben.searches.mark.getMockImplementation()!;
    let answerList!: () => void;
    let answerMark!: () => void;
    ben.searches.list.mockImplementationOnce(() => new Promise(resolve => { answerList = () => resolve(read()); }));
    ben.searches.mark.mockImplementationOnce(async (...request) => {
      await new Promise<void>(resolve => { answerMark = resolve; });
      return mark(...request);
    });

    await router.push(`/inventory?search=${invoices.id}`);
    await settle();
    // Ben marks another search while the list is read for the address. The list arrives before the answer to the mark.
    const marking = session.markInventorySearch(orders.id, 'favourite', true);
    answerList();
    await settle();
    expect(session.activeInventorySearch).toBeUndefined();
    expect(notice()).toBe('');
    expect(address()).toBe(`/inventory?search=${invoices.id}`);

    answerMark();
    expect(await marking).toBe('done');
    await settle();
    expect(session.activeInventorySearch?.id).toBe(invoices.id);
    expect(notice()).toBe('');
    expect(address()).toBe(`/inventory?search=${invoices.id}`);
  });

  it('takes a search that does not exist out of the address also when an earlier list is answered last', async () => {
    const { ada, ben } = adaAndBen();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const { address, notice, router, session } = await screen(ben);
    const read = ben.searches.list.getMockImplementation()!;
    const answers: Array<() => void> = [];
    const late = () => new Promise<Awaited<ReturnType<typeof read>>>(resolve => { answers.push(() => resolve(read())); });
    ben.searches.list.mockImplementationOnce(late).mockImplementationOnce(late);

    await router.push(`/inventory?search=${orders.id}`);
    await settle();
    await router.push('/inventory?search=00000000-0000-4000-8000-000000000000');
    await settle();
    expect(answers).toHaveLength(2);
    // The list that was asked for with the later address arrives first.
    answers[1]!();
    await settle();
    expect(notice()).toBe(GONE);
    expect(address()).toBe('/inventory');

    answers[0]!();
    await settle();
    expect(session.activeInventorySearch).toBeUndefined();
    expect(notice()).toBe(GONE);
    expect(address()).toBe('/inventory');
  });

  it('says that a search was not opened, and keeps its address, when the list cannot be read for the address', async () => {
    const { ada, ben } = adaAndBen();
    const { address, notice, router, session } = await screen(ben);
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });

    ben.state.down = true;
    await router.push(`/inventory?search=${orders.id}`);
    await settle();
    expect(session.inventorySearchesStatus).toBe('error');
    expect(session.activeInventorySearch).toBeUndefined();
    expect(notice()).toBe('The searches could not be read, so the search was not opened.');
    // The list was read when the model was opened, and once more for the address.
    expect(ben.searches.list).toHaveBeenCalledTimes(2);
    expect(address()).toBe(`/inventory?search=${orders.id}`);

    // The list is read again, for example with Try again in the panel, and the search of the address opens.
    ben.state.down = false;
    await session.loadInventorySearches();
    await settle();
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    expect(notice()).toBe('');
  });

  it('leaves the changed filters of the open search as they are when the list cannot be read again', async () => {
    const account = ada();
    const orders = await account.searches.add({ name: 'Orders', definition: inventory('order') });
    const { address, button, notice, session } = await screen(account, `/inventory?search=${orders.id}`);
    session.search = 'invoice';
    await settle();
    expect(text(button())).toBe('Search: Orders Modified');

    account.state.down = true;
    await session.loadInventorySearches();
    await settle();
    expect(session.inventorySearchesStatus).toBe('error');
    expect(session.search).toBe('invoice');
    expect(text(button())).toBe('Search: Orders Modified');
    expect(address()).toBe(`/inventory?search=${orders.id}`);
    expect(notice()).toBe('');
  });

  it('has no Searches button for an account that reads a part of the model', async () => {
    const whole = await screen(ada());
    expect(text(whole.button())).toBe('Searches');
    mounted?.unmount();
    await stop?.();

    const part = await screen(ada(), '/inventory', { visibleGraphRoles: ['model'] });
    expect(part.session.inventorySearchesStatus).toBe('unavailable');
    expect(part.button()).toBeNull();
  });
});

describe('the filters that find nothing, among the filters on the screen', () => {
  const kernel = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
  const shopModel = readFileSync(join(kernel, 'fixtures/interoperability/archimate4-demo.trig'), 'utf8');
  const AM4 = 'https://meta.linked.archi/archimate4/onto#';
  const SHOP = 'https://example.org/acme/shop/';

  it('marks a relationship and a property condition that nothing in the model can meet, and names both', async () => {
    const pinia = createPinia();
    const session = useSessionStore(pinia);
    await session.start(new LocalModelSource({ initial: { text: shopModel, name: 'shop.trig' } }));
    stop = () => session.stop();
    const { root } = await mount(InventoryActiveFilters, pinia, '/inventory');
    const field = session.inventoryFilterFields[0]!.path;
    // A condition has no identifier of its own. Each is the second of its kind here, after one that finds elements.
    session.relationFilters = [
      { typeIri: AM4 + 'Realization', target: { kind: 'element', iri: SHOP + 'gift-wrapping' } },
      { typeIri: AM4 + 'Realization', target: { kind: 'element', iri: SHOP + 'removed-service' } },
    ];
    session.propertyFilters = [{ path: field, test: 'any' }, { path: 'urn:test:retired#field', test: 'none' }];
    await nextTick();

    const chips = [...root.querySelectorAll('.law-inventory-filter-chip')];
    const marked = chips.filter(chip => chip.classList.contains('law-inventory-filter-chip-empty'))
      .map(chip => text(chip.querySelector('button')));
    expect(chips).toHaveLength(4);
    expect(chips.map(chip => chip.classList.contains('law-inventory-filter-chip-empty'))).toEqual([false, true, false, true]);
    expect(text(root.querySelector('.law-inventory-empty-filters'))).toBe(`Nothing in this model matches: ${marked.join('; ')}`);
  });
});
