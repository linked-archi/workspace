import { createApp, nextTick, type App } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceKey } from '../src/app/context';
import { resolveConfig, type RoutingConfig } from '../src/config';
import InventorySearches from '../src/features/inventory/InventorySearches.vue';
import { createTranslator } from '../src/i18n';
import { CURATOR, EDITOR, VIEWER, actor, searchServer, searchSession, type SearchAccount } from './search-server';

// The panel of Inventory's searches (Req 6.7, WD-97), over a store with the platform's rules.

const inventory = (search: string, more: Record<string, unknown> = {}) =>
  ({ kind: 'inventory', version: 1, search, columns: { order: ['name', 'type'] }, ...more });
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function people() {
  const server = searchServer();
  return {
    server,
    ada: server.account(actor('a'), 'Ada Example', EDITOR),
    ben: server.account(actor('b'), 'Ben Example', CURATOR),
    cy: server.account(actor('c'), undefined, VIEWER),
  };
}

let mounted: App | undefined;
let stop: (() => Promise<void>) | undefined;

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  await stop?.();
  stop = undefined;
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, 'clipboard');
});

async function settle() {
  for (let turn = 0; turn < 5; turn++) {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
  }
}

/** The panel for an account, in a page whose address names the screen unless `routing` says otherwise. */
async function panel(account: SearchAccount, routing: RoutingConfig = { mode: 'hash' }) {
  const { capabilities, pinia, session } = await searchSession(account);
  stop = () => session.stop();
  const empty = { render: () => null };
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', name: 'home', component: empty }, { path: '/inventory', name: 'inventory', component: empty },
  ] });
  await router.push('/inventory');
  const closed = vi.fn();
  mounted = createApp(InventorySearches, { panelId: 'searches-panel', onClose: closed });
  mounted.use(pinia);
  mounted.use(router);
  mounted.provide(WorkspaceKey, { config: resolveConfig({ locale: 'en', routing }, {}), t: createTranslator('en'), emit: () => {} });
  const root = document.createElement('div');
  document.body.append(root);
  mounted.mount(root);
  await settle();
  const region = root.querySelector('section')!;
  const buttons = (within: ParentNode = region) => [...within.querySelectorAll('button')];
  const button = (name: string, within: ParentNode = region) => buttons(within).find(item => text(item) === name);
  const press = async (control: HTMLElement | null | undefined) => {
    if (!control) throw new Error('The panel has no such control.');
    control.click();
    await settle();
  };
  const entry = (name: string) => [...region.querySelectorAll<HTMLElement>('[data-search]')]
    .find(item => text(item.querySelector('[data-part=name]')) === name);
  const part = (name: string, which: 'favourite' | 'name' | 'actions') =>
    entry(name)?.querySelector<HTMLButtonElement>(`[data-part=${which}]`);
  const block = (name: string) => entry(name)!.querySelector<HTMLElement>('.law-inventory-search-actions')!;
  /** Shows the actions of a search, and returns their names. A search without actions has no button for them. */
  const actions = async (name: string) => {
    const more = part(name, 'actions');
    if (!more) return [];
    if (more.getAttribute('aria-expanded') !== 'true') await press(more);
    return buttons(block(name)).map(text);
  };
  const act = async (name: string, action: string) => {
    await actions(name);
    await press(button(action, block(name)));
  };
  const groups = () => [...region.querySelectorAll('.law-inventory-search-group')].map(group => [
    text(group.querySelector('h2')), [...group.querySelectorAll('[data-part=name]')].map(text),
  ]);
  const field = (label: string, within: ParentNode = region) =>
    [...within.querySelectorAll('label')].find(item => text(item).startsWith(label))?.querySelector('input');
  const fill = async (label: string, value: string, within: ParentNode = region) => {
    const input = field(label, within);
    if (!input) throw new Error(`The panel has no field ${label}.`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await nextTick();
  };
  const submit = async (within: ParentNode = region) => {
    within.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  };
  const said = () => ({
    status: [...region.querySelectorAll('[role=status]')].map(text),
    alert: [...region.querySelectorAll('[role=alert]')].map(text),
  });
  return { act, actions, block, button, capabilities, closed, entry, field, fill, groups, part, press, region, said, session, submit };
}

it('lists the favourites first, then the account\'s own searches, then what others shared', async () => {
  const { ada, ben } = people();
  await ada.searches.add({ name: 'Applications', description: 'Every application', definition: inventory('app'), shared: true });
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  await ada.searches.add({ name: 'Drafts', definition: inventory('draft') });
  const billing = await ben.searches.add({ name: 'Billing', definition: inventory('bill') });
  await ben.searches.add({ name: 'Contracts', definition: inventory('contract'), shared: true });
  await ben.searches.mark(orders.id, 'favourite', true);
  await ben.searches.mark(billing.id, 'opensFirst', true);
  const { entry, groups, part, region } = await panel(ben);

  expect(region.getAttribute('aria-label')).toBe('Searches');
  expect(text(region.querySelector('p.law-muted')))
    .toBe('A search is yours alone until you share it. A shared search is for everybody who reads this model.');
  // A search that Ada keeps to herself is not Ben's to see.
  expect(groups()).toEqual([['Favourites', ['Orders']], ['Mine', ['Billing', 'Contracts']], ['Shared', ['Applications']]]);
  for (const group of region.querySelectorAll('.law-inventory-search-group')) {
    expect(group.querySelector('ul')!.getAttribute('aria-labelledby')).toBe(group.querySelector('h2')!.id);
  }
  expect(text(entry('Applications'))).toContain('Every application');
  expect(text(entry('Applications'))).toContain('Shared by Ada Example');
  expect(text(entry('Contracts'))).toContain('Shared by you');
  expect(text(entry('Billing'))).toContain('Opens with Inventory');
  expect(text(entry('Billing'))).not.toContain('Shared');
  expect(part('Orders', 'favourite')!.getAttribute('aria-pressed')).toBe('true');
  expect(part('Orders', 'favourite')!.getAttribute('aria-label')).toBe('Favourite: Orders');
  expect(part('Billing', 'favourite')!.getAttribute('aria-pressed')).toBe('false');
  // Somebody may have changed the list since the model was opened, so the panel reads it again.
  expect(ben.searches.list).toHaveBeenCalledTimes(2);
});

it('offers a curator every action on a shared search, and on a search of the curator\'s own', async () => {
  const { ada, ben } = people();
  await ada.searches.add({ name: 'Applications', definition: inventory('app'), shared: true });
  await ben.searches.add({ name: 'Billing', definition: inventory('bill') });
  await ben.searches.add({ name: 'Contracts', definition: inventory('contract'), shared: true });
  const { actions } = await panel(ben);

  expect(await actions('Billing')).toEqual(['Rename…', 'Share', 'Copy address', 'Use when Inventory opens', 'Remove']);
  expect(await actions('Contracts')).toEqual(['Rename…', 'Stop sharing', 'Copy address', 'Use when Inventory opens', 'Remove']);
  expect(await actions('Applications')).toEqual(['Rename…', 'Stop sharing', 'Copy address', 'Use when Inventory opens', 'Remove']);
});

it('offers a copy in place of the actions that the account may not take', async () => {
  const { ada, ben, cy } = people();
  await ada.searches.add({ name: 'Applications', definition: inventory('app'), shared: true });
  await ben.searches.add({ name: 'Contracts', definition: inventory('contract'), shared: true });
  await cy.searches.add({ name: 'Mine alone', definition: inventory('mine') });
  const viewer = await panel(cy);
  // A viewer shares nothing, and changes only the searches that she keeps to herself.
  expect(await viewer.actions('Applications')).toEqual(['Copy address', 'Use when Inventory opens', 'Save a copy…']);
  expect(await viewer.actions('Mine alone')).toEqual(['Rename…', 'Copy address', 'Use when Inventory opens', 'Remove']);
  expect(text(viewer.entry('Contracts'))).toContain('Shared by Ben Example');
  mounted?.unmount();
  await stop?.();

  // An editor changes her own shared search, and not the shared search of another member.
  const editor = await panel(ada);
  expect(await editor.actions('Applications')).toEqual(['Rename…', 'Stop sharing', 'Copy address', 'Use when Inventory opens', 'Remove']);
  expect(await editor.actions('Contracts')).toEqual(['Copy address', 'Use when Inventory opens', 'Save a copy…']);
});

it('offers no action on a search that the account can neither read nor change', async () => {
  const { ada, cy } = people();
  await ada.searches.add({ name: 'Matrix', definition: { kind: 'matrix', rows: [] }, shared: true });
  await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  const { actions, part } = await panel(cy);
  // A viewer keeps a copy of a shared search, sends its address or has Inventory open with it. Each of these needs
  // a search that this workspace can read. The viewer can still mark the search as a favourite.
  expect(part('Matrix', 'actions')).toBeNull();
  expect(part('Matrix', 'favourite')).not.toBeNull();
  expect(await actions('Orders')).toEqual(['Copy address', 'Use when Inventory opens', 'Save a copy…']);
});

it('offers no Save for an open search that the account may not change', async () => {
  const { ada, cy } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  const { button, region, session } = await panel(cy);
  expect(await session.openInventorySearch(orders.id)).toBe('done');
  session.search = 'invoice';
  await nextTick();
  expect(text(region)).toContain('Orders is open. The filters or the columns have changed since.');
  expect(button('Save')).toBeUndefined();
  expect(button('Save as…')).toBeDefined();
  expect(button('Close search')).toBeDefined();
});

it('keeps the filters as a new search, and saves later changes to the open search', async () => {
  const { server, ada } = people();
  const { button, entry, field, fill, part, press, region, said, session, submit } = await panel(ada);
  expect(text(region)).toContain('No searches yet.');
  expect(button('Save')).toBeUndefined();

  session.search = 'order';
  await press(button('Save as…'));
  expect(document.activeElement).toBe(field('Name'));
  expect(button('Save search')!.disabled).toBe(true);
  await fill('Name', 'Orders');
  await fill('Description', 'For the order desk');
  await submit();
  expect(said()).toEqual({ status: ['Saved Orders.'], alert: [] });
  expect(region.querySelector('form')).toBeNull();
  expect(part('Orders', 'name')!.getAttribute('aria-current')).toBe('true');
  expect(document.activeElement).toBe(part('Orders', 'name'));
  expect(text(entry('Orders'))).toContain('For the order desk');
  expect(text(region)).toContain('Orders is open.');
  expect(button('Save')!.disabled).toBe(true);

  session.search = 'invoice';
  await nextTick();
  expect(text(region)).toContain('Orders is open. The filters or the columns have changed since.');
  expect(button('Save')!.disabled).toBe(false);
  await press(button('Save'));
  expect(said()).toEqual({ status: ['Saved Orders.'], alert: [] });
  expect(button('Save')!.disabled).toBe(true);
  expect([...server.kept.values()].map(search => search.definition.search)).toEqual(['invoice']);
});

it('says why a save on top of somebody else\'s change was refused, and lets the person save again', async () => {
  const { server, ada, ben } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  const { button, press, said, session } = await panel(ben);
  expect(await session.openInventorySearch(orders.id)).toBe('done');
  await ada.searches.change(orders.id, orders.revision, { definition: inventory('invoice') });

  session.search = 'payment';
  await nextTick();
  await press(button('Save'));
  expect(said().alert).toEqual(['Somebody else changed this search in the meantime, and nothing was saved. '
    + 'Save again to replace their version, or use Save as… to keep both.']);
  expect(server.kept.get(orders.id)?.definition.search).toBe('invoice');
  expect(button('Save')!.disabled).toBe(false);
  await press(button('Save'));
  expect(said()).toEqual({ status: ['Saved Orders.'], alert: [] });
  expect(server.kept.get(orders.id)?.definition.search).toBe('payment');
});

it('says that the open search was changed by somebody since, until it is opened again', async () => {
  const { ada, ben } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  const { button, closed, part, press, said, session } = await panel(ben);
  await session.openInventorySearch(orders.id);
  await ada.searches.change(orders.id, orders.revision, { definition: inventory('invoice') });
  await session.loadInventorySearches();
  await nextTick();

  expect(said().status).toEqual(['Somebody changed Orders since you opened it. Open it again to see it as it is now.']);
  expect(button('Save')!.disabled).toBe(true);
  await press(part('Orders', 'name'));
  expect(closed).toHaveBeenCalledTimes(1);
  expect(session.search).toBe('invoice');
  expect(said().status).toEqual([]);
});

it('closes after it opened a search, and stays open to say why a search was not opened', async () => {
  const { ada } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  await ada.searches.add({ name: 'Matrix', definition: { kind: 'matrix', rows: [] } });
  const { actions, closed, part, press, said, session } = await panel(ada);

  await press(part('Matrix', 'name'));
  expect(said().alert).toEqual(['This version of the workspace cannot read this search.']);
  expect(closed).not.toHaveBeenCalled();
  // Such a search has no address and cannot be the one that Inventory opens with. Its owner can still manage it.
  expect(await actions('Matrix')).toEqual(['Rename…', 'Share', 'Remove']);

  await press(part('Orders', 'name'));
  expect(closed).toHaveBeenCalledTimes(1);
  expect(session.search).toBe('order');
  expect(said().alert).toEqual([]);
});

it('closes the open search, and Inventory shows every element again', async () => {
  const { ada } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { button, part, press, region, said, session } = await panel(ada);
  expect(button('Close search')).toBeUndefined();

  await session.openInventorySearch(orders.id);
  await nextTick();
  await press(button('Close search'));
  expect(said()).toEqual({ status: ['Closed Orders. Inventory shows every element again.'], alert: [] });
  expect(session.search).toBe('');
  expect(session.activeInventorySearch).toBeUndefined();
  expect(part('Orders', 'name')!.hasAttribute('aria-current')).toBe(false);
  expect(button('Close search')).toBeUndefined();
  expect(document.activeElement).toBe(region);
});

it('renames a search and changes its description, and says whose search already has the name', async () => {
  const { server, ada } = people();
  const orders = await ada.searches.add({ name: 'Orders', description: 'For the order desk', definition: inventory('order') });
  await ada.searches.add({ name: 'Invoices', definition: inventory('invoice') });
  await ada.searches.add({ name: 'Deliveries', definition: inventory('delivery'), shared: true });
  await ada.searches.add({ name: 'Returns', definition: inventory('return'), shared: true });
  const { act, block, button, entry, field, fill, part, press, said, submit } = await panel(ada);

  await act('Orders', 'Rename…');
  expect(field('Name', block('Orders'))!.value).toBe('Orders');
  expect(field('Description', block('Orders'))!.value).toBe('For the order desk');
  expect(document.activeElement).toBe(field('Name', block('Orders')));
  await fill('Name', 'invoices', block('Orders'));
  await submit(block('Orders'));
  expect(said().alert).toEqual(['You already have a search of your own with this name.']);
  expect(field('Name', block('Orders'))!.value).toBe('invoices');

  await fill('Name', 'Order list', block('Orders'));
  await fill('Description', '', block('Orders'));
  await submit(block('Orders'));
  expect(said()).toEqual({ status: ['Saved the changes to Order list.'], alert: [] });
  expect(server.kept.get(orders.id)).toMatchObject({ name: 'Order list' });
  expect(server.kept.get(orders.id)?.description).toBeUndefined();
  expect(text(entry('Order list'))).not.toContain('For the order desk');
  expect(document.activeElement).toBe(part('Order list', 'name'));

  await act('Returns', 'Rename…');
  await fill('Name', 'Deliveries', block('Returns'));
  await submit(block('Returns'));
  expect(said().alert).toEqual(['A shared search already has this name.']);
  await press(button('Cancel', block('Returns')));
  expect(block('Returns').querySelector('form')).toBeNull();
  expect(document.activeElement).toBe(part('Returns', 'actions'));
});

it('shares a search and stops sharing it, and says what that means for the others', async () => {
  const { server, ada } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { act, actions, entry, part, said } = await panel(ada);

  await act('Orders', 'Share');
  expect(said()).toEqual({ status: ['Orders is shared with everybody who reads this model.'], alert: [] });
  expect(text(entry('Orders'))).toContain('Shared by you');
  expect(server.kept.get(orders.id)?.shared).toBe(true);
  expect(document.activeElement).toBe(part('Orders', 'actions'));
  expect(await actions('Orders')).toContain('Stop sharing');

  await act('Orders', 'Stop sharing');
  expect(said()).toEqual({ status: ['Orders is yours alone again.'], alert: [] });
  expect(text(entry('Orders'))).not.toContain('Shared');
  expect(server.kept.get(orders.id)?.shared).toBe(false);
});

it('takes the search of another member off the list when a curator stops its sharing', async () => {
  const { ada, ben } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  await ada.searches.add({ name: 'Returns', definition: inventory('return'), shared: true });
  await ada.searches.add({ name: 'Returns', definition: inventory('drafts') });
  const { act, entry, region, said } = await panel(ben);

  await act('Returns', 'Stop sharing');
  expect(said().alert).toEqual(['Its author already has a search of their own with this name.']);
  expect(entry('Returns')).toBeDefined();

  await act('Orders', 'Stop sharing');
  expect(said()).toEqual({ status: ['Orders is no longer shared. It is its author\'s own search again.'], alert: [] });
  expect(entry('Orders')).toBeUndefined();
  expect(document.activeElement).toBe(region);
});

it('removes a search only after the person confirmed it', async () => {
  const { server, ada } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  await ada.searches.add({ name: 'Returns', definition: inventory('return'), shared: true });
  const { act, block, button, entry, press, region, said } = await panel(ada);

  await act('Orders', 'Remove');
  expect(text(block('Orders').querySelector('p'))).toBe('Remove Orders?');
  await press(button('Cancel', block('Orders')));
  expect(server.kept.size).toBe(2);

  await act('Returns', 'Remove');
  expect(text(block('Returns').querySelector('p'))).toBe('Remove Returns for everybody who reads this model?');
  await press(button('Remove', block('Returns')));
  expect(said()).toEqual({ status: ['Removed Returns.'], alert: [] });
  expect(entry('Returns')).toBeUndefined();
  expect([...server.kept.values()].map(search => search.name)).toEqual(['Orders']);
  expect(document.activeElement).toBe(region);
});

it('copies the address of a search, or shows it where the page may not use the clipboard', async () => {
  const { ada } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { act, field, region, said } = await panel(ada);
  const address = new URL(`/inventory?search=${orders.id}`, location.href).href;

  // This page has no clipboard, as in a frame whose host did not allow it.
  await act('Orders', 'Copy address');
  expect(said().status).toEqual(['Copy the address from the field.']);
  const shown = field('Address of Orders')!;
  expect(shown.readOnly).toBe(true);
  expect(shown.value).toBe(address);
  expect(document.activeElement).toBe(shown);
  expect([shown.selectionStart, shown.selectionEnd]).toEqual([0, address.length]);

  const writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await act('Orders', 'Copy address');
  expect(writeText).toHaveBeenCalledWith(address);
  expect(said().status).toEqual(['Copied the address of Orders.']);
  expect(region.querySelector('input[readonly]')).toBeNull();
});

it('offers no address in a page whose address does not name the screen', async () => {
  const { ada } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { actions } = await panel(ada, { mode: 'memory' });
  expect(await actions('Orders')).toEqual(['Rename…', 'Share', 'Use when Inventory opens', 'Remove']);
});

it('marks a favourite and the search that Inventory opens with', async () => {
  const { ada } = people();
  await ada.searches.add({ name: 'Applications', definition: inventory('app') });
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { act, block, button, entry, groups, part, press, said } = await panel(ada);

  await press(part('Orders', 'favourite'));
  expect(said()).toEqual({ status: ['Orders is a favourite.'], alert: [] });
  expect(groups()).toEqual([['Favourites', ['Orders']], ['Mine', ['Applications']]]);
  expect(part('Orders', 'favourite')!.getAttribute('aria-pressed')).toBe('true');
  expect(document.activeElement).toBe(part('Orders', 'favourite'));
  await press(part('Orders', 'favourite'));
  expect(said().status).toEqual(['Orders is no longer a favourite.']);
  expect(groups()).toEqual([['Mine', ['Applications', 'Orders']]]);

  await act('Applications', 'Use when Inventory opens');
  expect(said().status).toEqual(['Inventory opens with Applications from now on.']);
  expect(button('Use when Inventory opens', block('Applications'))!.getAttribute('aria-pressed')).toBe('true');
  expect(text(entry('Applications'))).toContain('Opens with Inventory');
  // Inventory opens with one search, so choosing another takes the mark off the first.
  await act('Orders', 'Use when Inventory opens');
  expect(text(entry('Applications'))).not.toContain('Opens with Inventory');
  expect(text(entry('Orders'))).toContain('Opens with Inventory');
  await act('Orders', 'Use when Inventory opens');
  expect(said().status).toEqual(['Inventory no longer opens with Orders.']);
});

it('keeps a copy of a shared search under a name of the account\'s own', async () => {
  const { ada, cy } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  const { act, block, field, fill, groups, said, submit } = await panel(cy);

  await act('Orders', 'Save a copy…');
  expect(field('Name', block('Orders'))!.value).toBe('Orders');
  expect(field('Description', block('Orders'))).toBeUndefined();
  await fill('Name', 'My orders', block('Orders'));
  await submit(block('Orders'));
  expect(said()).toEqual({ status: ['Saved a copy as My orders.'], alert: [] });
  expect(groups()).toEqual([['Mine', ['My orders']], ['Shared', ['Orders']]]);
});

it('has a field to find a search once there are more than ten', async () => {
  const { ada } = people();
  for (let number = 1; number <= 10; number++) {
    await ada.searches.add({ name: `Search ${String(number).padStart(2, '0')}`, definition: inventory(String(number)),
      ...(number === 7 ? { description: 'For the order desk' } : {}) });
  }
  const { groups, region, said, session } = await panel(ada);
  expect(region.querySelector('input[type=search]')).toBeNull();

  await ada.searches.add({ name: 'Search 11', definition: inventory('11') });
  await session.loadInventorySearches();
  await nextTick();
  const find = region.querySelector<HTMLInputElement>('input[type=search]')!;
  expect(find.getAttribute('aria-label')).toBe('Find a search');
  const type = async (value: string) => {
    find.value = value;
    find.dispatchEvent(new Event('input'));
    await nextTick();
  };
  await type(' DESK ');
  expect(groups()).toEqual([['Mine', ['Search 07']]]);
  await type('search 1');
  expect(groups()).toEqual([['Mine', ['Search 10', 'Search 11']]]);
  await type('no such search');
  expect(groups()).toEqual([]);
  expect(said().status).toEqual(['No search matches.']);
});

it('shows only that the searches could not be read, and reads them again on request', async () => {
  const { ada } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  ada.state.down = true;
  const { button, groups, press, region, said } = await panel(ada);
  expect(said().alert).toEqual(['The searches could not be read.']);
  expect(groups()).toEqual([]);
  expect(button('Save as…')).toBeUndefined();
  expect(region.getAttribute('aria-busy')).toBe('false');

  ada.state.down = false;
  await press(button('Try again'));
  expect(said().alert).toEqual([]);
  expect(groups()).toEqual([['Mine', ['Orders']]]);
  expect(button('Save as…')).toBeDefined();
});

it('closes an open form with Escape, and only then the panel', async () => {
  const { ada } = people();
  const { button, closed, press, region } = await panel(ada);
  await press(button('Save as…'));
  const escape = () => region.querySelector('input, button')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

  escape();
  await settle();
  expect(region.querySelector('form')).toBeNull();
  expect(closed).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(region);
  escape();
  expect(closed).toHaveBeenCalledTimes(1);
});

it('closes with one Escape once the search with the open form is no longer listed', async () => {
  const { ada, ben } = people();
  const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
  const { act, block, closed, entry, region, session } = await panel(ben);
  await act('Orders', 'Rename…');
  expect(block('Orders').querySelector('form')).not.toBeNull();

  await ada.searches.remove(orders.id, orders.revision);
  await session.loadInventorySearches();
  await settle();
  expect(entry('Orders')).toBeUndefined();
  region.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  expect(closed).toHaveBeenCalledTimes(1);
});

it('closes the form and the actions of a search once the account can take no action on it', async () => {
  const { ada, ben } = people();
  await ada.searches.add({ name: 'Matrix', definition: { kind: 'matrix', rows: [] }, shared: true });
  const { act, block, closed, entry, part, region, session } = await panel(ben);
  // A curator renames a shared search that this workspace cannot read. A viewer can take no action on it.
  await act('Matrix', 'Rename…');
  expect(block('Matrix').querySelector('form')).not.toBeNull();

  ben.state.access = VIEWER;
  await session.loadInventorySearches();
  await settle();
  expect(part('Matrix', 'actions')).toBeNull();
  expect(entry('Matrix')!.querySelector('.law-inventory-search-actions')).toBeNull();
  region.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  expect(closed).toHaveBeenCalledTimes(1);
});

it('takes no second action while a change is on its way to the source', async () => {
  const { ada } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { act, block, button, part, region, said } = await panel(ada);
  const change = ada.searches.change.getMockImplementation()!;
  let answer!: () => void;
  const asked = new Promise<void>(resolve => { answer = resolve; });
  ada.searches.change.mockImplementationOnce(async (...request) => { await asked; return change(...request); });

  await act('Orders', 'Share');
  expect(region.getAttribute('aria-busy')).toBe('true');
  expect(part('Orders', 'name')!.disabled).toBe(true);
  expect(part('Orders', 'favourite')!.disabled).toBe(true);
  expect(button('Remove', block('Orders'))!.disabled).toBe(true);
  expect(button('Save as…')!.disabled).toBe(true);
  button('Share', block('Orders'))!.click();
  answer();
  await settle();
  expect(ada.searches.change).toHaveBeenCalledTimes(1);
  expect(region.getAttribute('aria-busy')).toBe('false');
  expect(said().status).toEqual(['Orders is shared with everybody who reads this model.']);
});

it('says nothing about a change whose answer comes after the model was opened again', async () => {
  const { ada } = people();
  await ada.searches.add({ name: 'Orders', definition: inventory('order') });
  const { act, said, session } = await panel(ada);
  const change = ada.searches.change.getMockImplementation()!;
  let answer!: () => void;
  const asked = new Promise<void>(resolve => { answer = resolve; });
  ada.searches.change.mockImplementationOnce(async (...request) => { await asked; return change(...request); });

  await act('Orders', 'Share');
  const before = session.openModel;
  await session.refreshVersion();
  await settle();
  expect(session.openModel).not.toBe(before);
  answer();
  await settle();
  // The answer is about a search of the model that was open before.
  expect(said()).toEqual({ status: [], alert: [] });
});

it('lists the searches that the page keeps without groups, marks, sharing and addresses', async () => {
  const server = searchServer();
  const { actions, button, field, fill, part, press, region, said, session, submit } =
    await panel(server.account(actor('d'), undefined, undefined));
  expect(text(region.querySelector('p.law-muted'))).toBe('Your searches are kept until this page is closed.');

  session.search = 'order';
  await press(button('Save as…'));
  expect(field('Description')).toBeUndefined();
  await fill('Name', 'Orders');
  await submit();
  expect(said()).toEqual({ status: ['Saved Orders.'], alert: [] });
  expect(region.querySelector('h2')).toBeNull();
  expect(region.querySelector('ul')!.getAttribute('aria-label')).toBe('Searches');
  expect(part('Orders', 'favourite')).toBeNull();
  expect(await actions('Orders')).toEqual(['Rename…', 'Remove']);
});
