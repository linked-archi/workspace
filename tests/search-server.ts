import { createPinia } from 'pinia';
import { vi } from 'vitest';
import type { ModelSearch, ModelSearches, SearchAccess, SearchDefinition } from '../src/sources/model-searches';
import type { ModelSource, PlatformBranchSession } from '../src/sources/model-source';
import { createStubSource } from '../src/sources/stub-source';
import { useSessionStore } from '../src/stores/session';

/** What each role may do with the searches of a model, as the platform answers it (PD-32). */
export const VIEWER: SearchAccess = { add: true, share: false, manage: false };
export const EDITOR: SearchAccess = { add: true, share: true, manage: false };
export const CURATOR: SearchAccess = { add: true, share: true, manage: true };

export const actor = (digit: string) => 'oidc-' + digit.repeat(64);
export const searchRefused = (status: number, code: string, search?: ModelSearch) =>
  Object.assign(new Error('Refused.'), { status, code, ...(search ? { search } : {}) });

interface Kept {
  id: string;
  revision: number;
  name: string;
  description?: string;
  definition: SearchDefinition;
  shared: boolean;
  authorId: string;
  authorName?: string;
}

/**
 * The searches that a platform keeps for one model, and its answers to each account: the rules of PD-32 that the
 * workspace depends on. An account's `state` can change while its session runs: its access, as after a change of
 * its role, and `down`, which makes every reading of the list fail.
 */
export function searchServer() {
  const kept = new Map<string, Kept>();
  const favourites = new Map<string, Set<string>>();
  const first = new Map<string, string>();
  let next = 1;
  const revision = (count: number) => count.toString(16).padStart(64, '0');
  const taken = (name: string, shared: boolean, authorId: string, except?: string) => [...kept.values()].some(other =>
    other.id !== except && other.name.toLowerCase() === name.toLowerCase()
    && (shared ? other.shared : !other.shared && other.authorId === authorId));

  function account(id: string, name: string | undefined, access: SearchAccess | undefined) {
    const state = { access, down: false };
    const shown = (search: Kept): ModelSearch => ({
      id: search.id, revision: revision(search.revision), name: search.name,
      ...(search.description === undefined ? {} : { description: search.description }),
      // As a store answers it: a copy, so that a change to one answer changes no other.
      definition: JSON.parse(JSON.stringify(search.definition)) as SearchDefinition,
      shared: search.shared, own: search.authorId === id, authorId: search.authorId,
      ...(search.authorName === undefined ? {} : { authorName: search.authorName }),
      favourite: favourites.get(id)?.has(search.id) ?? false, opensFirst: first.get(id) === search.id,
      createdAt: '2027-01-02T09:00:00Z', changedAt: '2027-01-02T09:00:00Z',
    });
    const visible = (searchId: string) => {
      const search = kept.get(searchId);
      if (!state.access) throw searchRefused(403, 'forbidden');
      if (!search || (!search.shared && search.authorId !== id)) throw searchRefused(404, 'not_found');
      return search;
    };
    const changeable = (search: Kept, rev: string) => {
      if (revision(search.revision) !== rev) throw searchRefused(412, 'search_changed', shown(search));
      const own = search.authorId === id;
      if (!state.access?.add || !(search.shared ? state.access.manage || (own && state.access.share) : own))
        throw searchRefused(403, 'forbidden');
    };
    const searches = {
      list: vi.fn<ModelSearches['list']>(async () => {
        if (state.down) {
          // A request that fails has been on the network, so its failure arrives in a later task. A caller that
          // asks again without end then fails a test, and does not keep the test from ending.
          await new Promise(resolve => setTimeout(resolve));
          throw new Error('The platform does not answer.');
        }
        if (!state.access) throw searchRefused(403, 'forbidden');
        return [...kept.values()].filter(search => search.shared || search.authorId === id).map(shown);
      }),
      add: vi.fn<ModelSearches['add']>(async ({ name: title, description, definition, shared = false }) => {
        if (!state.access?.add || (shared && !state.access.share)) throw searchRefused(403, 'forbidden');
        if (taken(title, shared, id)) throw searchRefused(409, 'search_exists');
        const search: Kept = {
          id: `${next.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`, revision: next++, name: title,
          ...(description === undefined ? {} : { description }), definition, shared, authorId: id,
          ...(name === undefined ? {} : { authorName: name }),
        };
        kept.set(search.id, search);
        return shown(search);
      }),
      change: vi.fn<ModelSearches['change']>(async (searchId, rev, change) => {
        const search = visible(searchId);
        changeable(search, rev);
        const title = change.name ?? search.name;
        const shared = change.shared ?? search.shared;
        if (shared && !search.shared && !state.access?.share) throw searchRefused(403, 'forbidden');
        if ((title !== search.name || shared !== search.shared) && taken(title, shared, search.authorId, search.id))
          throw searchRefused(409, 'search_exists');
        search.name = title;
        search.shared = shared;
        if (change.description === null) delete search.description;
        else if (change.description !== undefined) search.description = change.description;
        if (change.definition) search.definition = change.definition;
        search.revision = next++;
        // A search whose sharing stops is its author's own again, and nobody else sees it.
        return shared || search.authorId === id ? shown(search) : undefined;
      }),
      remove: vi.fn<ModelSearches['remove']>(async (searchId, rev) => {
        changeable(visible(searchId), rev);
        kept.delete(searchId);
      }),
      mark: vi.fn<ModelSearches['mark']>(async (searchId, mark, set) => {
        visible(searchId);
        if (!state.access?.add) throw searchRefused(403, 'forbidden');
        if (mark === 'favourite') {
          const own = favourites.get(id) ?? new Set<string>();
          favourites.set(id, own);
          if (set) own.add(searchId);
          else own.delete(searchId);
        } else if (set) first.set(id, searchId);
        else if (first.get(id) === searchId) first.delete(id);
      }),
    } satisfies ModelSearches;
    return { id, name, searches, state };
  }
  return { account, kept, revision };
}

export type SearchAccount = ReturnType<ReturnType<typeof searchServer>['account']>;

/**
 * A source over the stub model, for an account of a platform that keeps searches. The account's access is read again
 * with each reading of the capabilities, as the platform source reads it. `platform` replaces fields of what the
 * platform gives with the open model.
 */
export function searchSource(account: SearchAccount, platform: Partial<PlatformBranchSession> = {}) {
  const stub = createStubSource();
  const capabilities = vi.fn(async () => ({
    ...await stub.capabilities(), identity: { actorId: account.id, ...(account.name ? { name: account.name } : {}) },
    ...(account.state.access ? { searches: { ...account.state.access } } : {}),
  }));
  const source: ModelSource = {
    ...stub, capabilities,
    open: async ref => {
      const model = await stub.open(ref);
      const branch = { id: 'main', name: 'main', modelId: 'orders', headVersion: model.base.id };
      return { ...model, platform: { branch, assetBundle: { id: 'bundle', sha256: '0'.repeat(64) }, searches: account.searches,
        branches: async () => [branch], publish: vi.fn(), previewMerge: vi.fn(), review: vi.fn(), ...platform } };
    },
  };
  return { capabilities, source };
}

/** A session of the workspace over `searchSource`, once it has read the searches or has failed to. */
export async function searchSession(account: SearchAccount, platform: Partial<PlatformBranchSession> = {}) {
  const { capabilities, source } = searchSource(account, platform);
  const pinia = createPinia();
  const session = useSessionStore(pinia);
  await session.start(source);
  await listed(session);
  return { capabilities, pinia, session };
}

/** Waits until the session has read its searches, or has failed to. */
export async function listed(session: ReturnType<typeof useSessionStore>) {
  for (let turn = 0; turn < 50 && session.inventorySearchesStatus === 'loading'; turn++) {
    await new Promise(resolve => setTimeout(resolve));
  }
}
