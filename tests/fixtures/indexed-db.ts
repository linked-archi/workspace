import { vi } from 'vitest';

type Key = string | readonly Key[];

/** Compares two keys as IndexedDB does, for the keys that the workspace uses: texts, and arrays, which sort after texts. */
function compare(a: Key, b: Key): number {
  if (typeof a === 'string' || typeof b === 'string') {
    if (typeof a !== 'string') return 1;
    if (typeof b !== 'string') return -1;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    const order = compare(a[index]!, b[index]!);
    if (order) return order;
  }
  return a.length - b.length;
}

class KeyRange {
  constructor(readonly lower: Key, readonly upper: Key) {}
  static bound(lower: Key, upper: Key): KeyRange { return new KeyRange(lower, upper); }
}

/**
 * Puts a stand-in for the browser's IndexedDB in place, with one object store. jsdom and Node have none.
 * Returns what the store holds. While `failure.put` has an error, adding and replacing is refused with it, as when the
 * disk is full. Deleting still works then.
 */
export function fakeIndexedDb() {
  let entries: { readonly key: Key; readonly value: unknown }[] = [];
  const failure: { put?: Error } = {};
  const matching = (query: Key | KeyRange) => entries.filter(({ key }) => query instanceof KeyRange
    ? compare(key, query.lower) >= 0 && compare(key, query.upper) <= 0 : compare(key, query) === 0);
  const without = (query: Key | KeyRange) => {
    const found = matching(query);
    return entries.filter(entry => !found.includes(entry));
  };
  const database = {
    close() {},
    transaction() {
      const transaction = { error: null as Error | null, oncomplete: () => {}, onerror: () => {}, onabort: () => {}, objectStore: () => store };
      const request = <T>(run: () => T, refused?: () => Error | undefined) => {
        const made = { result: undefined as T | undefined, onsuccess: () => {} };
        // The browser answers later, so what the caller changes in between must not reach the store.
        setTimeout(() => {
          const error = refused?.();
          if (error) {
            transaction.error = error;
            transaction.onabort();
            return;
          }
          made.result = run();
          made.onsuccess();
          transaction.oncomplete();
        });
        return made;
      };
      const store = {
        get: (key: Key) => request(() => structuredClone(matching(key)[0]?.value)),
        getAll: (query: Key | KeyRange) => request(() => matching(query).map(entry => structuredClone(entry.value))),
        getAllKeys: (query: Key | KeyRange) => request(() => matching(query).map(entry => entry.key)),
        count: (query: Key | KeyRange) => request(() => matching(query).length),
        delete: (query: Key | KeyRange) => request(() => { entries = without(query); }),
        put: (value: unknown, key: Key) => {
          const copy = structuredClone(value);
          return request(() => { entries = [...without(key), { key, value: copy }].sort((a, b) => compare(a.key, b.key)); }, () => failure.put);
        },
      };
      return transaction;
    },
  };
  vi.stubGlobal('IDBKeyRange', KeyRange);
  vi.stubGlobal('indexedDB', {
    open() {
      const opening = { result: database, onsuccess: () => {}, onerror: () => {}, onupgradeneeded: () => {} };
      queueMicrotask(() => opening.onsuccess());
      return opening;
    },
  });
  return { failure, keys: () => entries.map(entry => entry.key), values: () => entries.map(entry => entry.value) };
}
