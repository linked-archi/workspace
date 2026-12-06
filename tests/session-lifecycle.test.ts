// @vitest-environment node
import { createPinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { useSessionStore } from '../src/stores/session';
import { createStubSource } from '../src/sources/stub-source';
import type { OpenModel, Page, ElementRow } from '../src/sources/model-source';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

async function stubModel() {
  const source = createStubSource();
  const [summary] = await source.listModels();
  return { source, model: await source.open(summary!.ref) };
}

it('closes a late open after the session has stopped', async () => {
  const { source, model } = await stubModel();
  const entered = deferred<void>();
  const opening = deferred<OpenModel>();
  const close = vi.fn(async () => {});
  const query = vi.fn(model.query);
  const session = useSessionStore(createPinia());
  const starting = session.start({
    ...source,
    open: () => {
      entered.resolve();
      return opening.promise;
    },
  });

  await entered.promise;
  await session.stop();
  opening.resolve({ ...model, close, query });
  await starting;

  expect(close).toHaveBeenCalledOnce();
  expect(query).not.toHaveBeenCalled();
  expect(session.openModel).toBeNull();
});

it('closes an acquired candidate while its inventory request is still outstanding', async () => {
  const { source, model } = await stubModel();
  const entered = deferred<void>();
  const inventory = deferred<Page<ElementRow>>();
  const close = vi.fn(async () => {});
  const session = useSessionStore(createPinia());
  const starting = session.start({
    ...source,
    open: async () => ({
      ...model,
      close,
      query: () => {
        entered.resolve();
        return inventory.promise;
      },
    }),
  });
  await entered.promise;
  expect(session.openModel).toBeNull();
  await session.stop();
  expect(close).toHaveBeenCalledOnce();
  inventory.resolve({ items: [], total: 0, offset: 0 });
  await starting;
  expect(close).toHaveBeenCalledOnce();
  expect(session.openModel).toBeNull();
});

it('keeps the current handle when the replacement cannot be prepared', async () => {
  const { source, model } = await stubModel();
  const closeCurrent = vi.fn(async () => {});
  const closeCandidate = vi.fn(async () => {});
  const current = { ...model, close: closeCurrent };
  const session = useSessionStore(createPinia());
  await session.start({
    ...source,
    open: async () => current,
    importFile: async () => ({
      ...model,
      close: closeCandidate,
      query: async () => { throw new Error('Inventory is unavailable.'); },
    }),
  });

  await session.importFile(new File(['model'], 'model.ttl'));
  expect(session.openModel).toBe(current);
  expect(session.actionError).toBe('Inventory is unavailable.');
  expect(closeCandidate).toHaveBeenCalledOnce();
  expect(closeCurrent).not.toHaveBeenCalled();
  await session.stop();
  expect(closeCurrent).toHaveBeenCalledOnce();
});

it('releases both handles if a file import finishes after shutdown', async () => {
  const { source, model } = await stubModel();
  const entered = deferred<void>();
  const importing = deferred<OpenModel>();
  const closeCurrent = vi.fn(async () => {});
  const closeCandidate = vi.fn(async () => {});
  const session = useSessionStore(createPinia());
  await session.start({
    ...source,
    open: async () => ({ ...model, close: closeCurrent }),
    importFile: () => {
      entered.resolve();
      return importing.promise;
    },
  });
  const opening = session.importFile(new File(['model'], 'model.ttl'));

  await entered.promise;
  await session.stop();
  expect(closeCurrent).toHaveBeenCalledOnce();
  importing.resolve({ ...model, close: closeCandidate });
  await opening;
  expect(closeCandidate).toHaveBeenCalledOnce();
  expect(session.openModel).toBeNull();
});
