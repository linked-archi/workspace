import type { EditableSnapshot } from '../model/editor-session';
import { LocalModelSource } from '../sources/local-source';
import type { ModelSource } from '../sources/model-source';

const pageDrafts = new WeakMap<ModelSource, Map<string, EditableSnapshot>>();

export function draftStorageForSource(source: ModelSource): typeof draftStorage {
  const local = source instanceof LocalModelSource;
  const sourceId = source.sourceId;
  if (sourceId?.trim()) {
    const kind = local ? 'local' : 'custom';
    return (key, value) => draftStorage(JSON.stringify([kind, sourceId, key]), value);
  }
  // Keep the existing keys for ordinary local RDF files opened before source IDs were available.
  if (local) return draftStorage;

  // Anonymous host adapters can recover across a remount of the same object within this page.
  let drafts = pageDrafts.get(source);
  if (!drafts) {
    drafts = new Map();
    pageDrafts.set(source, drafts);
  }
  const sourceDrafts = drafts;
  return async (key, value) => {
    if (value === undefined) return structuredClone(sourceDrafts.get(key));
    if (value === null) sourceDrafts.delete(key);
    else sourceDrafts.set(key, structuredClone(value));
  };
}

/**
 * Runs one request on the store that holds the drafts in the browser's IndexedDB, and returns its result after the
 * transaction has completed. Rejects if the browser cannot open or change the store.
 */
export async function requestDrafts<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open('linked-archi-workspace-drafts', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('drafts');
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('drafts', mode);
      const request = make(transaction.objectStore('drafts'));
      let result: T;
      request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Workspace-only, revision-keyed drafts. No token or user contact data is persisted here. */
export async function draftStorage(key: string, value?: EditableSnapshot | null): Promise<EditableSnapshot | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  if (value === undefined) return requestDrafts('readonly', store => store.get(key) as IDBRequest<EditableSnapshot | undefined>);
  if (value === null) await requestDrafts('readwrite', store => store.delete(key));
  else await requestDrafts('readwrite', store => store.put(value, key));
}
