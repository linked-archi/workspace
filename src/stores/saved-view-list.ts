import { LocalModelSource } from '../sources/local-source';
import type { ModelSource } from '../sources/model-source';

export interface SavedViewList<View> {
  readonly durable: boolean;
  list(): Promise<View[]>;
  save(view: View): Promise<View[]>;
  remove(id: string): Promise<View[]>;
}

export class DuplicateSavedViewNameError extends Error {
  constructor() { super('A saved view already has this name.'); }
}

/** Browser-local preferences scoped by the model and its source (WD-28, WD-58). */
export function savedViewList<View extends { id: string; name: string }>(
  databaseName: string, storeName: string, copy: (view: View) => View,
) {
  type Lists = Map<string, View[]>;
  type Change = (views: readonly View[]) => View[];
  const namedLists: Lists = new Map();
  const pageLists = new WeakMap<ModelSource, Lists>();
  const version = 1;

  function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => blocked ? request.result.close() : resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('The saved views database could not be opened.'));
      };
    });
  }

  function transactionViews(db: IDBDatabase, key: string, change?: Change): Promise<View[]> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, change ? 'readwrite' : 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(key);
      let views: View[] = [];
      let failure: unknown;
      request.onsuccess = () => {
        try {
          const record = request.result as { version?: number; views?: View[] } | null | undefined;
          if (record !== undefined && (record?.version !== version || !Array.isArray(record.views))) {
            throw new Error('The saved views format could not be read.');
          }
          const current = record?.views ?? [];
          views = change ? change(current) : current;
          if (change) store.put({ version, views }, key);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(views);
      transaction.onabort = () => reject(failure ?? transaction.error);
    });
  }

  return (source: ModelSource, modelIri: string): SavedViewList<View> => {
    const local = source instanceof LocalModelSource;
    const sourceId = source.sourceId?.trim() ? source.sourceId : undefined;
    const named = local || sourceId !== undefined;
    const key = named ? JSON.stringify([local ? 'local' : 'custom', sourceId ?? null, modelIri]) : modelIri;
    let memory = named ? namedLists : pageLists.get(source);
    if (!memory) {
      memory = new Map();
      pageLists.set(source, memory);
    }
    const lists = memory;
    let durable = named && typeof indexedDB !== 'undefined';
    let opened = false;

    async function changeViews(change?: Change): Promise<View[]> {
      let db: IDBDatabase | undefined;
      if (durable) {
        try {
          db = await openDatabase();
          opened = true;
        } catch (error) {
          if (opened) throw error;
          durable = false;
        }
      }
      if (db) {
        try {
          return (await transactionViews(db, key, change)).map(copy);
        } finally {
          db.close();
        }
      }
      const current = lists.get(key) ?? [];
      const views = change ? change(current) : current;
      if (change) lists.set(key, views);
      return views.map(copy);
    }

    return {
      get durable() { return durable; },
      list: () => changeViews(),
      async save(view) {
        const saved = copy(view);
        const name = saved.name.trim();
        if (!name) throw new Error('Enter a name for the saved view.');
        return changeViews(views => {
          const others = views.filter(existing => existing.id !== saved.id);
          if (others.some(existing => existing.name.toLowerCase() === name.toLowerCase())) {
            throw new DuplicateSavedViewNameError();
          }
          return [...others, { ...saved, name }].sort((a, b) => a.name.localeCompare(b.name));
        });
      },
      remove: id => changeViews(views => views.filter(view => view.id !== id)),
    };
  };
}
