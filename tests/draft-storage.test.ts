import { afterEach, expect, it, vi } from 'vitest';
import type { EditableSnapshot } from '../src/model/editor-session';
import { LocalModelSource } from '../src/sources/local-source';
import { resolveSource } from '../src/sources/resolve';
import { createStubSource } from '../src/sources/stub-source';
import { draftStorage, draftStorageForSource } from '../src/stores/draft-storage';

afterEach(() => vi.unstubAllGlobals());

it('isolates drafts between anonymous adapters and recovers within the same page', async () => {
  const open = vi.fn();
  vi.stubGlobal('indexedDB', { open });
  const source = createStubSource();
  const other = createStubSource();
  const snapshot: EditableSnapshot = {
    model: 'urn:example:model', text: '', format: 'trig', base: ['original'], current: [],
    metamodels: [], assets: {},
  };
  await draftStorageForSource(source)('base', snapshot);
  snapshot.base[0] = 'mutated';
  expect(await draftStorageForSource(other)('base')).toBeUndefined();
  const remounted = draftStorageForSource(source);
  const recovered = await remounted('base');
  expect(recovered?.base).toEqual(['original']);
  recovered?.base.push('mutated');
  expect((await remounted('base'))?.base).toEqual(['original']);
  await remounted('base', null);
  expect(await remounted('base')).toBeUndefined();
  expect(open).not.toHaveBeenCalled();
});

it('keeps legacy local keys and encodes explicit source namespaces without collisions', async () => {
  const get = vi.fn((_key: string) => ({ result: undefined, onsuccess: () => {} }));
  const db = {
    close: () => {},
    transaction() {
      let request: ReturnType<typeof get>;
      const transaction = {
        oncomplete: () => {},
        objectStore: () => ({
          get(key: string) {
            request = get(key);
            return request;
          },
        }),
      };
      queueMicrotask(() => {
        request.onsuccess();
        transaction.oncomplete();
      });
      return transaction;
    },
  };
  vi.stubGlobal('indexedDB', {
    open() {
      const request = { result: db, onsuccess: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
  const legacy = draftStorageForSource(new LocalModelSource());
  expect(legacy).toBe(draftStorage);
  await legacy('model|base');
  const local = resolveSource({ kind: 'local', sourceId: 'a|b' });
  await draftStorageForSource(local)('c');
  await draftStorageForSource({ ...createStubSource(), sourceId: 'a|b' })('c');
  await draftStorageForSource({ ...createStubSource(), sourceId: 'a' })('b|c');
  expect(get.mock.calls.map(([key]) => key)).toEqual([
    'model|base',
    '["local","a|b","c"]',
    '["custom","a|b","c"]',
    '["custom","a","b|c"]',
  ]);
});
