import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUB_ROWS } from '../src/sources/stub-source';
import {
  CURATOR, EDITOR, VIEWER, actor, listed, searchRefused, searchServer, searchSession, type SearchAccount,
} from './search-server';

// The searches of Inventory as the session keeps them (Req 6.7, WD-97), against a store with the platform's rules.

/** A definition as Inventory writes it, for a text filter. */
const inventory = (search: string, more: Record<string, unknown> = {}) =>
  ({ kind: 'inventory', version: 1, search, columns: { order: ['name', 'type'] }, ...more });

function people() {
  const server = searchServer();
  return {
    server,
    ada: server.account(actor('a'), 'Ada Example', EDITOR),
    ben: server.account(actor('b'), 'Ben Example', CURATOR),
    cy: server.account(actor('c'), undefined, VIEWER),
  };
}

/** Ada keeps a search for orders and shares it. Returns its identifier. */
async function sharedOrders(ada: SearchAccount): Promise<string> {
  return (await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true })).id;
}

const running: Array<{ stop(): Promise<void> }> = [];
async function sessionOf(account: SearchAccount, platform?: Parameters<typeof searchSession>[1]) {
  const started = await searchSession(account, platform);
  running.push(started.session);
  return started;
}
afterEach(async () => { await Promise.all(running.splice(0).map(session => session.stop())); });

describe('searches that the source of the model keeps', () => {
  it('reads the searches with the model, and does not ask again what the account may do', async () => {
    const { ada } = people();
    const { capabilities, session } = await sessionOf(ada);
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(session.inventorySearchesKept).toBe('source');
    expect(session.inventorySearches).toEqual([]);
    expect(ada.searches.list).toHaveBeenCalledTimes(1);
    expect(capabilities).toHaveBeenCalledTimes(1);
    expect(session.inventorySearchRights({ shared: false, own: true }))
      .toEqual({ add: true, change: true, share: true, unshare: false, mark: true });
  });

  it('keeps the filters as a search of the account\'s own, and saves later changes to the same search', async () => {
    const { server, ada } = people();
    const { session } = await sessionOf(ada);
    const type = STUB_ROWS[0].type;
    session.search = 'order';
    session.selectedTypes = [type];
    expect(await session.saveInventorySearchAs('  Orders ', ' Everything about orders ')).toBe('done');
    const [saved] = session.inventorySearches;
    expect(saved).toMatchObject({
      name: 'Orders', description: 'Everything about orders', shared: false, own: true, authorName: 'Ada Example',
      favourite: false, opensFirst: false,
    });
    expect(server.kept.get(saved.id)?.definition).toMatchObject({ kind: 'inventory', version: 1, search: 'order', types: [type] });
    expect(session.activeInventorySearch).toMatchObject({ id: saved.id, modified: false, outdated: false });

    // Space around the text filter is not a change to the search.
    session.search = ' order ';
    expect(session.activeInventorySearch?.modified).toBe(false);
    session.search = 'invoice';
    expect(session.activeInventorySearch?.modified).toBe(true);
    expect(await session.saveInventorySearch()).toBe('done');
    expect(session.inventorySearches).toHaveLength(1);
    expect(session.inventorySearches[0]).toMatchObject({ id: saved.id, name: 'Orders' });
    expect(session.inventorySearches[0].revision).not.toBe(saved.revision);
    expect(server.kept.get(saved.id)?.definition).toMatchObject({ search: 'invoice', types: [type] });
    expect(session.activeInventorySearch).toMatchObject({ id: saved.id, modified: false, outdated: false });
  });

  it('refuses a save on top of a change that somebody else made, and shows their version', async () => {
    const { server, ada, ben } = people();
    const first = await sessionOf(ada);
    first.session.search = 'order';
    expect(await first.session.saveInventorySearchAs('Orders')).toBe('done');
    const { id } = first.session.inventorySearches[0];
    expect(await first.session.changeInventorySearch(id, { shared: true })).toBe('done');

    const second = await sessionOf(ben);
    expect(await second.session.openInventorySearch(id)).toBe('done');
    expect(second.session.search).toBe('order');

    // Ada changes what the search looks for. Ben changes it as well, from the state that he opened.
    first.session.search = 'invoice';
    expect(await first.session.saveInventorySearch()).toBe('done');
    second.session.search = 'payment';
    expect(await second.session.saveInventorySearch()).toBe('changed');
    expect(server.kept.get(id)?.definition.search).toBe('invoice');

    // The refusal has Ada's version, so the list is not read again. Ben's filters stay on his screen.
    expect(ben.searches.list).toHaveBeenCalledTimes(1);
    expect(second.session.inventorySearches[0].settings?.search).toBe('invoice');
    expect(second.session.search).toBe('payment');
    expect(second.session.activeInventorySearch).toMatchObject({ id, modified: true, outdated: false });

    // He saves again, now knowingly over her version.
    expect(await second.session.saveInventorySearch()).toBe('done');
    expect(server.kept.get(id)?.definition.search).toBe('payment');
  });

  it('still refuses the save after the list was read again, and says that the open search is outdated', async () => {
    const { server, ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    expect(await session.openInventorySearch(id)).toBe('done');
    await ada.searches.change(id, session.inventorySearches[0].revision!, { definition: inventory('invoice') });

    await session.loadInventorySearches();
    // The list has Ada's version. Inventory shows what Ben opened, which he did not change.
    expect(session.inventorySearches[0].settings?.search).toBe('invoice');
    expect(session.search).toBe('order');
    expect(session.activeInventorySearch).toMatchObject({ id, modified: false, outdated: true });

    session.search = 'payment';
    expect(await session.saveInventorySearch()).toBe('changed');
    expect(server.kept.get(id)?.definition.search).toBe('invoice');
    expect(session.activeInventorySearch).toMatchObject({ id, modified: true, outdated: false });
  });

  it('shows the later state of an outdated search when the search is opened again', async () => {
    const { ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    await session.openInventorySearch(id);
    await ada.searches.change(id, session.inventorySearches[0].revision!, { definition: inventory('invoice') });
    await session.loadInventorySearches();

    expect(await session.openInventorySearch(id)).toBe('done');
    expect(session.search).toBe('invoice');
    expect(session.activeInventorySearch).toMatchObject({ id, modified: false, outdated: false });
  });

  it('keeps saving to a search that the same session renamed and shared in the meantime', async () => {
    const { server, ada } = people();
    const { session } = await sessionOf(ada);
    session.search = 'order';
    await session.saveInventorySearchAs('Orders');
    const { id } = session.inventorySearches[0];
    expect(await session.changeInventorySearch(id, { name: ' Order list ', description: 'For the order desk' })).toBe('done');
    expect(await session.changeInventorySearch(id, { shared: true })).toBe('done');
    expect(session.activeInventorySearch)
      .toMatchObject({ name: 'Order list', description: 'For the order desk', shared: true, modified: false, outdated: false });

    session.search = 'invoice';
    expect(await session.saveInventorySearch()).toBe('done');
    expect(server.kept.get(id)).toMatchObject({ name: 'Order list', shared: true, definition: { search: 'invoice' } });
  });

  it('does not take a rename for having seen the change that somebody else made', async () => {
    const { server, ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    await session.openInventorySearch(id);
    await ada.searches.change(id, session.inventorySearches[0].revision!, { definition: inventory('invoice') });
    await session.loadInventorySearches();

    // Ben renames the search as the list has it. Inventory still shows what he opened.
    expect(await session.changeInventorySearch(id, { name: 'Order list' })).toBe('done');
    expect(session.activeInventorySearch).toMatchObject({ name: 'Order list', outdated: true });
    session.search = 'payment';
    expect(await session.saveInventorySearch()).toBe('changed');
    expect(server.kept.get(id)?.definition.search).toBe('invoice');
  });

  it('asks again what the account may do when a change is refused because its role was lowered', async () => {
    const { ada } = people();
    const { capabilities, session } = await sessionOf(ada);
    await session.saveInventorySearchAs('Orders');
    const { id } = session.inventorySearches[0];
    expect(await session.changeInventorySearch(id, { shared: true })).toBe('done');
    expect(session.inventorySearchRights(session.inventorySearches[0])).toMatchObject({ change: true, unshare: true });

    // An administrator makes Ada a viewer. Her page still shows what an editor may do.
    ada.state.access = VIEWER;
    expect(await session.changeInventorySearch(id, { name: 'Order list' })).toBe('forbidden');
    expect(session.inventorySearches[0].name).toBe('Orders');
    expect(capabilities).toHaveBeenCalledTimes(2);
    expect(session.capabilities?.searches).toEqual(VIEWER);
    // A viewer changes no shared search, not even one of her own.
    expect(session.inventorySearchRights(session.inventorySearches[0]))
      .toEqual({ add: true, change: false, share: false, unshare: false, mark: true });

    // Nothing is sent for a save that the account may no longer make. It still keeps searches of its own.
    session.search = 'invoice';
    expect(await session.saveInventorySearch()).toBe('failed');
    expect(ada.searches.change).toHaveBeenCalledTimes(2);
    expect(await session.saveInventorySearchAs('My invoices')).toBe('done');
  });

  it('keeps the searches in the page from the moment that the source offers none', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada);
    await session.saveInventorySearchAs('Orders');
    expect(session.activeInventorySearch).toBeDefined();

    ada.state.access = undefined;
    await session.loadInventorySearches();
    await vi.waitFor(() => expect(session.inventorySearchesKept).toBe('page'));
    await listed(session);
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(session.inventorySearches).toEqual([]);
    expect(session.activeInventorySearch).toBeUndefined();
  });

  it('says that a search is gone for an account that does not see it, and opens it once it is shared', async () => {
    const { ada, cy } = people();
    const first = await sessionOf(ada);
    first.session.search = 'order';
    await first.session.saveInventorySearchAs('Orders');
    const { id } = first.session.inventorySearches[0];

    const second = await sessionOf(cy);
    expect(second.session.inventorySearches).toEqual([]);
    expect(await second.session.openInventorySearch(id)).toBe('gone');
    expect(second.session.activeInventorySearch).toBeUndefined();

    await first.session.changeInventorySearch(id, { shared: true });
    await second.session.loadInventorySearches();
    expect(await second.session.openInventorySearch(id)).toBe('done');
    expect(second.session.search).toBe('order');
    expect(second.session.inventorySearches[0]).toMatchObject({ own: false, shared: true, authorName: 'Ada Example' });
    // A viewer reads the shared search and marks it, and changes nothing about it.
    expect(second.session.inventorySearchRights(second.session.inventorySearches[0]))
      .toEqual({ add: true, change: false, share: false, unshare: false, mark: true });
  });

  it('lists a search with a condition that this version does not know, and does not open or copy it', async () => {
    const { server, ada } = people();
    const later = await ada.searches.add({ name: 'Costly', definition: inventory('', {
      properties: [{ path: 'urn:example:cost', test: 'above', value: '100' }],
    }) });
    await ada.searches.add({ name: 'Matrix', definition: { kind: 'matrix', rows: [] } });
    ada.searches.add.mockClear();
    const { session } = await sessionOf(ada);
    expect(session.inventorySearches.map(({ name, settings }) => [name, settings])).toEqual([['Costly', undefined], ['Matrix', undefined]]);

    expect(await session.openInventorySearch(later.id)).toBe('unreadable');
    expect(session.activeInventorySearch).toBeUndefined();
    expect(await session.copyInventorySearch(later.id, 'My copy')).toBe('unreadable');
    expect(ada.searches.add).not.toHaveBeenCalled();

    // The account can still mark it, rename it and remove it. *Jump to…* leaves it out.
    expect(await session.markInventorySearch(later.id, 'favourite', true)).toBe('done');
    expect(session.jumpSearches('')).toEqual([]);
    expect(await session.changeInventorySearch(later.id, { name: 'From a later version' })).toBe('done');
    expect(ada.searches.change).toHaveBeenLastCalledWith(later.id, later.revision, { name: 'From a later version' });
    expect(server.kept.get(later.id)?.definition).toMatchObject({ properties: [{ test: 'above' }] });
    expect(await session.removeInventorySearch(later.id)).toBe('done');
    expect(session.inventorySearches.map(item => item.name)).toEqual(['Matrix']);
  });

  it('keeps an account\'s own favourites and the one search that Inventory opens with', async () => {
    const { ada, cy } = people();
    const applications = await ada.searches.add({ name: 'Applications', definition: inventory('app') });
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order'), shared: true });
    const { session } = await sessionOf(ada);
    const marks = () => session.inventorySearches.map(({ name, favourite, opensFirst }) => ({ name, favourite, opensFirst }));

    expect(await session.markInventorySearch(orders.id, 'favourite', true)).toBe('done');
    expect(session.jumpSearches('')).toEqual([{ id: orders.id, name: 'Orders' }]);
    expect(session.jumpSearches(' ORD ')).toEqual([{ id: orders.id, name: 'Orders' }]);
    expect(session.jumpSearches('app')).toEqual([]);
    expect(await session.markInventorySearch(applications.id, 'opensFirst', true)).toBe('done');
    expect(await session.markInventorySearch(orders.id, 'opensFirst', true)).toBe('done');
    const expected = [
      { name: 'Applications', favourite: false, opensFirst: false }, { name: 'Orders', favourite: true, opensFirst: true },
    ];
    expect(marks()).toEqual(expected);
    // A mark is the account's own and leaves the search as it is, so the revision stays.
    expect(session.inventorySearches[1].revision).toBe(orders.revision);
    await session.loadInventorySearches();
    expect(marks()).toEqual(expected);

    // Cy sees the shared search without Ada's marks. A viewer has marks of her own.
    const other = await sessionOf(cy);
    expect(other.session.inventorySearches).toMatchObject([{ id: orders.id, favourite: false, opensFirst: false }]);
    expect(await other.session.markInventorySearch(orders.id, 'favourite', true)).toBe('done');
    expect(await session.markInventorySearch(orders.id, 'favourite', false)).toBe('done');
    expect(session.jumpSearches('')).toEqual([]);
    await other.session.loadInventorySearches();
    expect(other.session.inventorySearches[0].favourite).toBe(true);
  });

  it('opens the chosen search when Inventory first shows the model, and never again', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    await ada.searches.mark(orders.id, 'opensFirst', true);
    const { session } = await sessionOf(ada);

    expect(await session.openFirstInventorySearch(true)).toBe('done');
    expect(session.search).toBe('order');
    expect(session.activeInventorySearch).toMatchObject({ id: orders.id, modified: false });

    // The person clears the filters, and comes back to Inventory later.
    session.clearInventoryFilters();
    expect(await session.openFirstInventorySearch(true)).toBeUndefined();
    expect(session.search).toBe('');
  });

  it('leaves the chosen search closed when the address names something else, or a filter is set already', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    await ada.searches.mark(orders.id, 'opensFirst', true);

    const addressed = await sessionOf(ada);
    expect(await addressed.session.openFirstInventorySearch(false)).toBeUndefined();
    expect(await addressed.session.openFirstInventorySearch(true)).toBeUndefined();
    expect(addressed.session.activeInventorySearch).toBeUndefined();

    const filtered = await sessionOf(ada);
    filtered.session.search = 'invoice';
    expect(await filtered.session.openFirstInventorySearch(true)).toBeUndefined();
    expect(filtered.session.search).toBe('invoice');
    expect(filtered.session.activeInventorySearch).toBeUndefined();
  });

  it('waits for the list before it opens the chosen search', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    await ada.searches.mark(orders.id, 'opensFirst', true);
    const read = ada.searches.list.getMockImplementation()!;
    let answer!: () => void;
    const asked = new Promise<void>(resolve => { answer = resolve; });
    ada.searches.list.mockImplementationOnce(async () => { await asked; return read(); });
    const { session } = await sessionOf(ada);

    expect(session.inventorySearchesStatus).toBe('loading');
    expect(await session.openFirstInventorySearch(true)).toBeUndefined();
    answer();
    await listed(session);
    expect(await session.openFirstInventorySearch(true)).toBe('done');
    expect(session.activeInventorySearch?.id).toBe(orders.id);
  });

  it('refuses a name that the account already uses, and leaves the screen as it is', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada);
    session.search = 'order';
    await session.saveInventorySearchAs('Orders');
    session.search = 'invoice';
    expect(await session.saveInventorySearchAs('orders')).toBe('exists');
    expect(session.inventorySearches).toHaveLength(1);
    expect(session.search).toBe('invoice');
    expect(session.activeInventorySearch).toMatchObject({ name: 'Orders', modified: true });
    expect(session.inventorySearchesStatus).toBe('ready');
  });

  it('sends nothing for a name, a description or a set of filters that the source would refuse', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada);
    for (const name of ['', '   ', 'n'.repeat(121), 'two\nlines', 'a\ttab']) {
      expect(await session.saveInventorySearchAs(name)).toBe('invalid');
    }
    expect(await session.saveInventorySearchAs('Orders', 'd'.repeat(501))).toBe('invalid');
    expect(await session.saveInventorySearchAs('Orders', 'two\nlines')).toBe('invalid');
    session.selectedTypes = Array.from({ length: 400 }, (_, index) => `https://example.test/types/${'t'.repeat(40)}${index}`);
    expect(await session.saveInventorySearchAs('Every type')).toBe('large');
    expect(ada.searches.add).not.toHaveBeenCalled();

    // The length is counted in characters as a person sees them, as the platform counts it.
    session.selectedTypes = [];
    expect(await session.saveInventorySearchAs('😀'.repeat(120), 'd'.repeat(500))).toBe('done');
    const { id } = session.inventorySearches[0];
    expect(await session.changeInventorySearch(id, { name: '  ' })).toBe('invalid');
    expect(await session.changeInventorySearch(id, { description: 'd'.repeat(501) })).toBe('invalid');
    expect(ada.searches.change).not.toHaveBeenCalled();
  });

  it('says when the source keeps no more searches, and when it gave no answer', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada);
    ada.searches.add.mockRejectedValueOnce(searchRefused(409, 'search_limit'));
    expect(await session.saveInventorySearchAs('Orders')).toBe('limit');
    ada.searches.add.mockRejectedValueOnce(new Error('The platform does not answer.'));
    expect(await session.saveInventorySearchAs('Orders')).toBe('failed');
    expect(session.inventorySearches).toEqual([]);
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(session.inventorySearchesBusy).toBe(false);
    // Neither refusal says that the list is another one than the screen shows.
    expect(ada.searches.list).toHaveBeenCalledTimes(1);
  });

  it('takes a search off the list when a curator stops the sharing of somebody else\'s search', async () => {
    const { server, ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    await session.openInventorySearch(id);

    expect(await session.changeInventorySearch(id, { shared: false })).toBe('done');
    expect(session.inventorySearches).toEqual([]);
    expect(session.activeInventorySearch).toBeUndefined();
    expect(server.kept.get(id)).toMatchObject({ shared: false, authorId: ada.id });
  });

  it('says that the author already has a search of the same name when the sharing cannot stop', async () => {
    const { ada, ben } = people();
    await ada.searches.add({ name: 'Orders', definition: inventory('drafts') });
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);

    expect(await session.changeInventorySearch(id, { shared: false })).toBe('exists');
    expect(session.inventorySearches).toMatchObject([{ id, shared: true }]);
  });

  it('sends only what a change alters, and nothing for a change that alters nothing', async () => {
    const { server, ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', description: 'For the order desk', definition: inventory('order') });
    const { session } = await sessionOf(ada);

    expect(await session.changeInventorySearch(orders.id, { name: ' Orders ', description: 'For the order desk', shared: false })).toBe('done');
    expect(ada.searches.change).not.toHaveBeenCalled();

    // An empty description takes the description away.
    expect(await session.changeInventorySearch(orders.id, { name: 'Orders', description: '  ' })).toBe('done');
    expect(ada.searches.change).toHaveBeenLastCalledWith(orders.id, orders.revision, { description: null });
    expect(session.inventorySearches[0].description).toBeUndefined();
    expect(server.kept.get(orders.id)?.description).toBeUndefined();
  });

  it('keeps the list and the open search when the list cannot be read again', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const { session } = await sessionOf(ada);
    await session.openInventorySearch(orders.id);

    ada.state.down = true;
    await session.loadInventorySearches();
    expect(session.inventorySearchesStatus).toBe('error');
    expect(session.inventorySearches).toHaveLength(1);
    expect(session.activeInventorySearch?.id).toBe(orders.id);
    // No change is sent while the list is not known to be the current one.
    expect(await session.changeInventorySearch(orders.id, { name: 'Order list' })).toBe('failed');
    expect(ada.searches.change).not.toHaveBeenCalled();

    ada.state.down = false;
    await session.loadInventorySearches();
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(await session.changeInventorySearch(orders.id, { name: 'Order list' })).toBe('done');
  });

  it('closes a search that somebody else removed, and leaves the filters on the screen', async () => {
    const { ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    await session.openInventorySearch(id);
    await ada.searches.remove(id, session.inventorySearches[0].revision!);

    session.search = 'payment';
    expect(await session.saveInventorySearch()).toBe('gone');
    expect(session.inventorySearches).toEqual([]);
    expect(session.activeInventorySearch).toBeUndefined();
    expect(session.search).toBe('payment');
  });

  it('does not put an earlier list back over a change that was made while the list was read', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const { session } = await sessionOf(ada);
    // The list is asked for, and is answered late with the state from before the rename.
    const earlier = await ada.searches.list();
    let answer!: () => void;
    ada.searches.list.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(earlier); }));
    const reading = session.loadInventorySearches();

    expect(await session.changeInventorySearch(orders.id, { name: 'Order list' })).toBe('done');
    answer();
    await reading;
    expect(session.inventorySearches.map(item => item.name)).toEqual(['Order list']);
    expect(session.inventorySearchesStatus).toBe('ready');
  });

  it('reads the list once more when a change to the searches ended while the list was read', async () => {
    const { ada, ben } = people();
    const invoices = await ben.searches.add({ name: 'Invoices', definition: inventory('invoice') });
    const { session } = await sessionOf(ben);
    // The list is asked for, and is answered late with the state from before Ada shared a search.
    const earlier = await ben.searches.list();
    let answer!: () => void;
    ben.searches.list.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(earlier); }));
    const reading = session.loadInventorySearches();
    await sharedOrders(ada);

    expect(await session.markInventorySearch(invoices.id, 'favourite', true)).toBe('done');
    answer();
    await reading;
    // The late answer may be from before the mark, so it was not used. The list that was read after it has both.
    expect(session.inventorySearches.map(item => [item.name, item.favourite])).toEqual([['Invoices', true], ['Orders', false]]);
    expect(session.inventorySearchesStatus).toBe('ready');
  });

  it('keeps a search open that was kept while the list was read', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada);
    // The list is asked for, and is answered late with the state from before the search was kept.
    const earlier = await ada.searches.list();
    let answer!: () => void;
    ada.searches.list.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(earlier); }));
    const reading = session.loadInventorySearches();

    session.search = 'order';
    expect(await session.saveInventorySearchAs('Orders')).toBe('done');
    answer();
    await reading;
    // The late answer does not have the new search. A list without the open search closes that search.
    const [kept] = session.inventorySearches;
    expect(kept?.name).toBe('Orders');
    expect(session.activeInventorySearch).toMatchObject({ id: kept!.id, modified: false });
  });

  it('ends a reading of the list that a later reading replaced only when the later list is there', async () => {
    const { ada, ben } = people();
    const { session } = await sessionOf(ben);
    const read = ben.searches.list.getMockImplementation()!;
    const earlier = await read();
    const answers: Array<() => void> = [];
    ben.searches.list
      .mockImplementationOnce(() => new Promise(resolve => { answers.push(() => resolve(earlier)); }))
      .mockImplementationOnce(() => new Promise(resolve => { answers.push(() => resolve(read())); }));
    let ended = false;
    const first = session.loadInventorySearches().then(() => { ended = true; });
    const second = session.loadInventorySearches();
    const id = await sharedOrders(ada);

    // The answer to the first reading is from before Ada shared the search. It is not used, and the call goes on.
    answers[0]!();
    await new Promise(resolve => setTimeout(resolve));
    expect(ended).toBe(false);
    expect(session.inventorySearches).toEqual([]);

    answers[1]!();
    await first;
    await second;
    expect(session.inventorySearches).toMatchObject([{ id }]);
    expect(ben.searches.list).toHaveBeenCalledTimes(3);
  });

  it('reads the list again after a refusal that does not say how the search is now', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const { session } = await sessionOf(ada);
    ada.searches.change.mockRejectedValueOnce(searchRefused(412, 'search_changed'));

    expect(await session.changeInventorySearch(orders.id, { name: 'Order list' })).toBe('changed');
    expect(ada.searches.list).toHaveBeenCalledTimes(2);
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(session.inventorySearches[0].name).toBe('Orders');
  });

  it('closes the open search when its later state is one that this version cannot read', async () => {
    const { ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    await session.openInventorySearch(id);
    await ada.searches.change(id, session.inventorySearches[0].revision!, {
      definition: { kind: 'inventory', version: 2, columns: { order: ['name'] } },
    });

    session.search = 'payment';
    expect(await session.saveInventorySearch()).toBe('changed');
    expect(session.inventorySearches[0].settings).toBeUndefined();
    expect(session.activeInventorySearch).toBeUndefined();
  });

  it('keeps a copy of a shared search as a search of the account\'s own', async () => {
    const { ada, cy } = people();
    const shared = await ada.searches.add({
      name: 'Orders', description: 'For the order desk', definition: inventory('order'), shared: true,
    });
    const { session } = await sessionOf(cy);

    expect(await session.copyInventorySearch(shared.id, ' My orders ')).toBe('done');
    const copy = session.inventorySearches.find(item => item.own)!;
    expect(copy).toMatchObject({ name: 'My orders', description: 'For the order desk', shared: false });
    expect(copy.settings).toEqual(session.inventorySearches.find(item => item.id === shared.id)?.settings);
    // A copy is kept beside what Inventory shows. It is not opened.
    expect(session.activeInventorySearch).toBeUndefined();
    expect(await session.copyInventorySearch(shared.id, 'my orders')).toBe('exists');
  });

  it('does not open a search for validation findings in a model that cannot be validated', async () => {
    const { ada } = people();
    const findings = await ada.searches.add({
      name: 'Violations', definition: inventory('', { findingsOnly: true, findingSeverities: ['Violation'] }),
    });
    const { session } = await sessionOf(ada);

    expect(await session.openInventorySearch(findings.id)).toBe('findings');
    expect(session.activeInventorySearch).toBeUndefined();
    expect(session.findingsOnly).toBe(false);
    expect(session.inventorySearchesBusy).toBe(false);
  });

  it('closes the open search, with the filters as they are or with none', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const { session } = await sessionOf(ada);
    const plain = JSON.parse(JSON.stringify(session.inventoryView));

    await session.openInventorySearch(orders.id);
    expect(session.inventoryView).not.toEqual(plain);
    session.closeInventorySearch();
    expect(session.activeInventorySearch).toBeUndefined();
    expect(session.search).toBe('order');
    expect(session.inventorySearches).toHaveLength(1);

    await session.openInventorySearch(orders.id);
    session.closeInventorySearch(true);
    expect(session.activeInventorySearch).toBeUndefined();
    expect(session.search).toBe('');
    expect(session.inventoryView).toEqual(plain);
    // Nothing is open, so nothing is reset.
    session.search = 'invoice';
    session.closeInventorySearch(true);
    expect(session.search).toBe('invoice');
  });

  it('has no searches once the session has stopped', async () => {
    const { ada } = people();
    await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const { session } = await sessionOf(ada);
    expect(session.inventorySearches).toHaveLength(1);

    await session.stop();
    expect(session.inventorySearchesStatus).toBe('unavailable');
    expect(session.inventorySearches).toEqual([]);
    expect(await session.saveInventorySearchAs('Invoices')).toBe('failed');
  });

  it('lists a shared search after the account\'s own search of the same name', async () => {
    const { ada, ben } = people();
    // Ben kept the shared search first, so its identifier sorts first.
    await ben.searches.add({ name: 'Orders', definition: inventory('shared'), shared: true });
    await ben.searches.add({ name: 'orders', definition: inventory('own') });
    await ada.searches.add({ name: 'Applications', definition: inventory('app'), shared: true });
    const { session } = await sessionOf(ben);
    expect(session.inventorySearches.map(({ name, shared }) => [name, shared]))
      .toEqual([['Applications', true], ['orders', false], ['Orders', true]]);
  });

  it('offers only reading to an account that keeps no searches of its own', async () => {
    const { server, ada } = people();
    const id = await sharedOrders(ada);
    const reader = server.account(actor('e'), 'Eve Example', { add: false, share: false, manage: false });
    const { session } = await sessionOf(reader);
    expect(session.inventorySearchesKept).toBe('source');
    expect(session.inventorySearchRights(session.inventorySearches[0]))
      .toEqual({ add: false, change: false, share: false, unshare: false, mark: false });
    expect(await session.openInventorySearch(id)).toBe('done');
    expect(session.search).toBe('order');
  });

  it('says that a search was not opened, and not that it is gone, while the list could not be read', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    ada.state.down = true;
    const { session } = await sessionOf(ada);
    expect(session.inventorySearchesStatus).toBe('error');
    expect(await session.openInventorySearch(orders.id)).toBe('failed');

    ada.state.down = false;
    await session.loadInventorySearches();
    expect(await session.openInventorySearch('00000000-0000-4000-8000-000000000000')).toBe('gone');
    expect(await session.openInventorySearch(orders.id)).toBe('done');
  });

  it('does not open a search again that left the list and came back', async () => {
    const { ada, ben } = people();
    const id = await sharedOrders(ada);
    const current = async () => (await ada.searches.list()).find(search => search.id === id)!.revision;
    const { session } = await sessionOf(ben);

    // Ada stops the sharing while Ben has the search open, and shares it again later.
    await session.openInventorySearch(id);
    await ada.searches.change(id, await current(), { shared: false });
    await session.loadInventorySearches();
    expect(session.inventorySearches).toEqual([]);
    await ada.searches.change(id, await current(), { shared: true });
    await session.loadInventorySearches();
    expect(session.inventorySearches).toMatchObject([{ id }]);
    expect(session.activeInventorySearch).toBeUndefined();

    // Ben, a curator, stops the sharing himself, and Ada shares the search again.
    await session.openInventorySearch(id);
    expect(await session.changeInventorySearch(id, { shared: false })).toBe('done');
    await ada.searches.change(id, await current(), { shared: true });
    await session.loadInventorySearches();
    expect(session.inventorySearches).toMatchObject([{ id }]);
    expect(session.activeInventorySearch).toBeUndefined();
  });

  it('takes the open search off the list when the source answers a save without the search', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const { session } = await sessionOf(ada);
    await session.openInventorySearch(orders.id);
    // A source answers so when the account no longer sees the search.
    ada.searches.change.mockResolvedValueOnce(undefined);

    session.search = 'invoice';
    expect(await session.saveInventorySearch()).toBe('done');
    expect(session.inventorySearches).toEqual([]);
    expect(session.activeInventorySearch).toBeUndefined();
    expect(session.search).toBe('invoice');
  });

  it('does not put an earlier list back over the version that a refused save showed', async () => {
    const { ada, ben } = people();
    const id = await sharedOrders(ada);
    const { session } = await sessionOf(ben);
    await session.openInventorySearch(id);
    // The list is asked for, and is answered late with the state from before Ada's change.
    const earlier = await ben.searches.list();
    let answer!: () => void;
    ben.searches.list.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(earlier); }));
    const reading = session.loadInventorySearches();
    await ada.searches.change(id, earlier[0].revision, { definition: inventory('invoice') });

    session.search = 'payment';
    expect(await session.saveInventorySearch()).toBe('changed');
    answer();
    await reading;
    expect(session.inventorySearches[0].settings?.search).toBe('invoice');
    expect(session.activeInventorySearch).toMatchObject({ id, modified: true, outdated: false });
  });

  it('sends no second change while one is on its way, and does not close the search that is being saved', async () => {
    const { ada } = people();
    const orders = await ada.searches.add({ name: 'Orders', definition: inventory('order') });
    const invoices = await ada.searches.add({ name: 'Invoices', definition: inventory('invoice') });
    const { session } = await sessionOf(ada);
    await session.openInventorySearch(orders.id);
    const change = ada.searches.change.getMockImplementation()!;
    let answer!: () => void;
    const asked = new Promise<void>(resolve => { answer = resolve; });
    ada.searches.change.mockImplementationOnce(async (...request) => { await asked; return change(...request); });

    session.search = 'payment';
    const saving = session.saveInventorySearch();
    expect(session.inventorySearchesBusy).toBe(true);
    expect(await session.changeInventorySearch(invoices.id, { shared: true })).toBe('failed');
    expect(await session.saveInventorySearchAs('Payments')).toBe('failed');
    expect(await session.removeInventorySearch(invoices.id)).toBe('failed');
    // The answer to the save makes the saved search the open one, with the filters that were saved.
    session.closeInventorySearch(true);
    expect(session.search).toBe('payment');
    answer();
    expect(await saving).toBe('done');
    expect(ada.searches.change).toHaveBeenCalledTimes(1);
    expect(ada.searches.add).toHaveBeenCalledTimes(2);
    expect(ada.searches.remove).not.toHaveBeenCalled();
    expect(session.inventorySearchesBusy).toBe(false);
    expect(session.activeInventorySearch).toMatchObject({ id: orders.id, modified: false });
  });
});

describe('searches that the page keeps', () => {
  it('keeps the searches of a source that offers none, without sharing and without marks', async () => {
    const server = searchServer();
    const account = server.account(actor('d'), undefined, undefined);
    const { session } = await sessionOf(account);
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(session.inventorySearchesKept).toBe('page');
    expect(account.searches.list).not.toHaveBeenCalled();
    expect(session.inventorySearchRights({ shared: false, own: true }))
      .toEqual({ add: true, change: true, share: false, unshare: false, mark: false });

    session.search = 'order';
    expect(await session.saveInventorySearchAs('Orders', 'The page keeps no description')).toBe('done');
    const { id } = session.inventorySearches[0];
    expect(session.inventorySearches[0]).toMatchObject({ name: 'Orders', shared: false, own: true, favourite: false, opensFirst: false });
    expect(session.inventorySearches[0].description).toBeUndefined();
    expect(session.activeInventorySearch).toMatchObject({ id, modified: false, outdated: false });
    expect(await session.saveInventorySearchAs('ORDERS')).toBe('exists');
    expect(await session.markInventorySearch(id, 'favourite', true)).toBe('failed');
    expect(await session.changeInventorySearch(id, { shared: true })).toBe('failed');
    expect(session.inventorySearches[0].shared).toBe(false);

    session.search = 'invoice';
    expect(await session.saveInventorySearch()).toBe('done');
    expect(await session.changeInventorySearch(id, { name: 'Invoices' })).toBe('done');
    session.search = '';
    expect(await session.openInventorySearch(id)).toBe('done');
    expect(session.search).toBe('invoice');
    expect(session.activeInventorySearch).toMatchObject({ id, name: 'Invoices', modified: false });
    expect(await session.removeInventorySearch(id)).toBe('done');
    expect(session.inventorySearches).toEqual([]);
    expect(session.activeInventorySearch).toBeUndefined();
    expect(account.searches.add).not.toHaveBeenCalled();
  });

  it('keeps the searches when the account may use searches and the open model comes without them', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada, { searches: undefined });
    expect(session.inventorySearchesKept).toBe('page');
    expect(session.inventorySearchesStatus).toBe('ready');
    expect(ada.searches.list).not.toHaveBeenCalled();
  });

  it('has no searches for an account that reads a part of the model', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada, { visibleGraphRoles: ['model'] });
    expect(session.inventorySearchesStatus).toBe('unavailable');
    expect(ada.searches.list).not.toHaveBeenCalled();
    expect(await session.saveInventorySearchAs('Orders')).toBe('failed');
    expect(await session.openInventorySearch('00000001-0000-4000-8000-000000000000')).toBe('failed');
    expect(await session.openFirstInventorySearch(true)).toBeUndefined();
  });
});

describe('filters that find nothing', () => {
  it('names a chosen type that no element of the model has', async () => {
    const { ada } = people();
    const { session } = await sessionOf(ada);
    expect([...session.emptyInventoryFilters]).toEqual([]);
    session.selectedTypes = [STUB_ROWS[0].type, 'https://example.test/types#Retired'];
    expect([...session.emptyInventoryFilters]).toEqual(['type:https://example.test/types#Retired']);
  });
});
