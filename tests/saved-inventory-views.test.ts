import { afterEach, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { LocalModelSource } from '../src/sources/local-source';
import { createStubSource } from '../src/sources/stub-source';
import {
  DuplicateInventoryViewNameError,
  savedInventoryViewsForModel,
  type SavedInventoryView,
} from '../src/stores/saved-inventory-views';

afterEach(() => vi.unstubAllGlobals());

const model = 'urn:example:shop';
const definition = 'http://www.w3.org/2004/02/skos/core#definition';

function view(id: string, name: string): SavedInventoryView {
  return {
    id, name, search: 'payments', types: ['urn:example:component'],
    relations: [{ typeIri: 'urn:example:assignment', target: { kind: 'element', iri: 'urn:example:shop-team' } }],
    findingsOnly: true,
    columns: {
      order: ['name', 'type', definition, 'iri'], widths: { [definition]: 240 },
      sort: { id: definition, direction: 'descending' }, frozen: definition,
    },
  };
}

it('preserves settings by value and scopes anonymous views to the same adapter and model', async () => {
  const open = vi.fn();
  vi.stubGlobal('indexedDB', { open });
  const source = createStubSource();
  const repository = savedInventoryViewsForModel(source, model);
  expect(repository.durable).toBe(false);
  const original = reactive(view('one', ' Shop audit '));
  const [saved] = await repository.save(original);
  expect(saved).toEqual(view('one', 'Shop audit'));
  original.columns.order.reverse();
  original.columns.widths[definition] = 96;
  saved.columns.order.pop();

  expect(await savedInventoryViewsForModel(source, model).list()).toEqual([view('one', 'Shop audit')]);
  expect(await savedInventoryViewsForModel(source, 'urn:example:orders').list()).toEqual([]);
  expect(await savedInventoryViewsForModel(createStubSource(), model).list()).toEqual([]);
  expect(open).not.toHaveBeenCalled();
});

it('supports page-only named views when IndexedDB is unavailable and refuses conflicting names', async () => {
  vi.stubGlobal('indexedDB', undefined);
  const sourceId = 'my-account';
  const first = savedInventoryViewsForModel(new LocalModelSource({ sourceId }), model);
  const second = savedInventoryViewsForModel(new LocalModelSource({ sourceId }), model);
  const custom = savedInventoryViewsForModel({ ...createStubSource(), sourceId }, model);
  expect(first.durable).toBe(false);

  await first.save(view('one', 'Shop audit'));
  await expect(second.save(view('two', ' SHOP AUDIT '))).rejects.toBeInstanceOf(DuplicateInventoryViewNameError);
  expect(await second.save(view('two', 'Other audit'))).toEqual([view('two', 'Other audit'), view('one', 'Shop audit')]);
  expect(await custom.list()).toEqual([]);
  expect(await first.remove('one')).toEqual([view('two', 'Other audit')]);
  expect(await second.remove('two')).toEqual([]);
});

it('discloses an unavailable browser store on the first open and keeps its views for the page', async () => {
  const denied = vi.fn(() => { throw new DOMException('Blocked by host', 'SecurityError'); });
  vi.stubGlobal('indexedDB', { open: denied });
  const repository = savedInventoryViewsForModel(new LocalModelSource(), 'urn:example:offline');
  expect(await repository.list()).toEqual([]);
  expect(repository.durable).toBe(false);
  expect(await repository.save(view('one', 'Offline view'))).toEqual([view('one', 'Offline view')]);
  expect(denied).toHaveBeenCalledTimes(1);
});
