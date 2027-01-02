import {
  changedSearch, searchRefusal, type ModelSearch, type ModelSearches, type SearchMark, type SearchOutcome,
} from '../sources/model-searches';
import { fitsSearchDefinition, readSearchDefinition, writeSearchDefinition } from './inventory-search-definition';
import {
  copyInventoryViewSettings, DuplicateInventoryViewNameError, type InventoryViewSettings, type SavedInventoryView,
  type SavedInventoryViews,
} from './saved-inventory-views';

/** A search of Inventory as the panel lists it, whether the browser keeps it or the source of the model (Req 6.7). */
export interface InventorySearch {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  /**
   * The filters, the columns and the sort. Absent for a search that this version of the workspace cannot read. Such
   * a search is listed and not opened (WD-97).
   */
  readonly settings?: InventoryViewSettings;
  readonly shared: boolean;
  /** The signed-in account is the author. Always `true` for a search that the browser keeps. */
  readonly own: boolean;
  readonly authorId?: string;
  readonly authorName?: string;
  readonly favourite: boolean;
  readonly opensFirst: boolean;
  /** The source's revision of the search, which a change names. Absent for a search that the browser keeps. */
  readonly revision?: string;
}

/**
 * Where the searches of the open model are kept: in this browser, in this page until it is closed, or at the source
 * of the model.
 */
export type SearchesKept = 'browser' | 'page' | 'source';

/** Changes to a search. A field that is left out stays as it is. `description: null` takes the description away. */
export interface InventorySearchChange {
  readonly name?: string;
  readonly description?: string | null;
  readonly settings?: InventoryViewSettings;
  readonly shared?: boolean;
}

/**
 * How a request about a search ended.
 * - `large`: the filters and columns are more than a source keeps as one search.
 * - `unreadable`: this version of the workspace cannot read the search.
 * - `findings`: the search filters by validation findings, and the model could not be validated.
 */
export type InventorySearchOutcome = SearchOutcome | 'large' | 'unreadable' | 'findings';

/**
 * The searches of the open model, kept by the browser or by the source. Both are used in the same way, so Inventory
 * has one panel for them (WD-97).
 */
export interface InventorySearchStore {
  readonly kept: SearchesKept;
  list(): Promise<InventorySearch[]>;
  add(name: string, settings: InventoryViewSettings, description?: string): Promise<InventorySearch>;
  /** Returns the search as it is afterwards, or `undefined` if the account no longer sees it. */
  change(search: InventorySearch, change: InventorySearchChange): Promise<InventorySearch | undefined>;
  remove(search: InventorySearch): Promise<void>;
  /** Present for a store that keeps an account's favourites and the search that Inventory opens with. */
  mark?(search: InventorySearch, mark: SearchMark, set: boolean): Promise<void>;
}

/** Thrown for a search whose filters and columns are more than a source keeps. */
export class SearchTooLargeError extends Error {
  constructor() { super('The filters and columns are too many to keep as one search.'); }
}

/**
 * Checks a name or a description as a source with the platform's limits keeps it: not empty, on one line and of at
 * most `most` characters (PD-32).
 */
export function fitsSearchText(text: string, most: number): boolean {
  return text !== '' && [...text].length <= most && !/\p{Cc}/u.test(text);
}

/** Returns the searches in the order of the list: by name, a shared one after an account's own with the same name. */
export function sortedSearches(searches: readonly InventorySearch[]): InventorySearch[] {
  return [...searches].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    || Number(a.shared) - Number(b.shared) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Returns how a request ended that a store refused, and the search as it is now where the refusal carries it. */
export function inventorySearchRefusal(error: unknown): { outcome: InventorySearchOutcome; current?: InventorySearch } {
  if (error instanceof DuplicateInventoryViewNameError) return { outcome: 'exists' };
  if (error instanceof SearchTooLargeError) return { outcome: 'large' };
  const current = changedSearch(error);
  return { outcome: searchRefusal(error) ?? 'failed', ...(current ? { current: fromSource(current) } : {}) };
}

/** The searches that the browser keeps for a model (WD-28, WD-97). */
export function browserSearches(views: SavedInventoryViews): InventorySearchStore {
  const entry = (view: SavedInventoryView): InventorySearch => ({
    id: view.id, name: view.name, settings: copyInventoryViewSettings(view), shared: false, own: true,
    favourite: false, opensFirst: false,
  });
  async function save(id: string, name: string, settings: InventoryViewSettings): Promise<InventorySearch> {
    const saved = (await views.save({ ...copyInventoryViewSettings(settings), id, name })).find(view => view.id === id);
    if (!saved) throw new Error('The browser did not keep the search.');
    return entry(saved);
  }
  return {
    get kept() { return views.durable ? 'browser' : 'page'; },
    list: async () => (await views.list()).map(entry),
    add: (name, settings) => save(crypto.randomUUID(), name, settings),
    change: async (search, change) => {
      if (change.shared) throw new Error('The browser shares no search.');
      const settings = change.settings ?? search.settings;
      if (!settings) throw new Error('The browser keeps no settings for this search.');
      return save(search.id, change.name ?? search.name, settings);
    },
    remove: async search => { await views.remove(search.id); },
  };
}

function fromSource(search: ModelSearch): InventorySearch {
  const settings = readSearchDefinition(search.definition);
  return {
    id: search.id, name: search.name,
    ...(search.description === undefined ? {} : { description: search.description }),
    ...(settings ? { settings } : {}),
    shared: search.shared, own: search.own, authorId: search.authorId,
    ...(search.authorName === undefined ? {} : { authorName: search.authorName }),
    favourite: search.favourite, opensFirst: search.opensFirst, revision: search.revision,
  };
}

/** The searches that the source of the model keeps, with sharing, favourites and the search that opens first (Req 6.7). */
export function sourceSearches(searches: ModelSearches): InventorySearchStore {
  const definitionOf = (settings: InventoryViewSettings) => {
    const definition = writeSearchDefinition(settings);
    // The source would refuse it with a reason that fits a name as well. Here the reason is known.
    if (!fitsSearchDefinition(definition)) throw new SearchTooLargeError();
    return definition;
  };
  const revisionOf = (search: InventorySearch) => {
    if (!search.revision) throw new Error('The search has no revision.');
    return search.revision;
  };
  return {
    kept: 'source',
    list: async () => (await searches.list()).map(fromSource),
    add: async (name, settings, description) =>
      fromSource(await searches.add({ name, ...(description ? { description } : {}), definition: definitionOf(settings) })),
    change: async (search, { name, description, settings, shared }) => {
      const changed = await searches.change(search.id, revisionOf(search), {
        ...(name === undefined ? {} : { name }),
        ...(description === undefined ? {} : { description }),
        ...(settings === undefined ? {} : { definition: definitionOf(settings) }),
        ...(shared === undefined ? {} : { shared }),
      });
      return changed && fromSource(changed);
    },
    remove: search => searches.remove(search.id, revisionOf(search)),
    mark: (search, mark, set) => searches.mark(search.id, mark, set),
  };
}
