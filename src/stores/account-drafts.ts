import type { DraftScope, VersionRef } from '../sources/model-source';
import { requestDrafts } from './draft-storage';

/** The changes of a draft, and what the draft was made on. The rest of the model is not in it. */
export interface DraftChanges {
  /** The version that the draft changes. */
  readonly base: VersionRef;
  /** The IRIs of the metamodels that the draft was edited with. */
  readonly metamodels: readonly string[];
  /** The digest of the metamodel files that the draft was edited with. */
  readonly assets: string;
  /** The statements that the draft adds and removes, as N-Triples lines. */
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** A draft that the browser keeps for the signed-in account. */
export interface KeptDraft extends DraftChanges {
  readonly id: string;
  /** The time of the last change, in ISO 8601. */
  readonly savedAt: string;
}

/** Returns `false` where the browser has no IndexedDB. Drafts then last as long as the page. */
export const canKeepDrafts = () => typeof indexedDB !== 'undefined';

/**
 * The drafts that this browser keeps for a signed-in account until the account signs out (WD-95).
 *
 * Each open page writes its draft under an identifier of its own. So two pages on the same model do not overwrite each
 * other's draft, and a draft that has not been recovered is still there after new edits.
 */
export class AccountDrafts {
  /** The first parts of every key, which select the drafts of this account. The other drafts have a text as their key. */
  private readonly account: readonly string[];

  constructor(private readonly scope: DraftScope) {
    this.account = ['account', scope.service, scope.account];
  }

  /** Returns the drafts of one branch of the scope's model, the latest first. */
  async list(branch: string): Promise<KeptDraft[]> {
    const drafts = await requestDrafts('readonly', store =>
      store.getAll(within([...this.account, this.scope.model, branch])) as IDBRequest<KeptDraft[]>);
    return drafts.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  async save(branch: string, id: string, changes: DraftChanges): Promise<void> {
    const draft: KeptDraft = { ...changes, id, savedAt: new Date().toISOString() };
    await requestDrafts('readwrite', store => store.put(draft, this.key(branch, id)));
  }

  async remove(branch: string, id: string): Promise<void> {
    await requestDrafts('readwrite', store => store.delete(this.key(branch, id)));
  }

  /** Counts the drafts of the account, on all the models of the service. */
  count(): Promise<number> {
    return requestDrafts('readonly', store => store.count(within(this.account)));
  }

  /**
   * Deletes the drafts of the account, on all the models of the service. Returns a function that puts them back, for a
   * sign-out that fails.
   */
  async clear(): Promise<() => Promise<void>> {
    const all = within(this.account);
    // Both lists are in the order of the keys.
    const [keys, drafts] = await Promise.all([
      requestDrafts('readonly', store => store.getAllKeys(all)),
      requestDrafts('readonly', store => store.getAll(all) as IDBRequest<KeptDraft[]>),
    ]);
    await requestDrafts('readwrite', store => store.delete(all));
    return async () => {
      for (const [index, key] of keys.entries())
        await requestDrafts('readwrite', store => store.put(drafts[index], key));
    };
  }

  private key(branch: string, id: string): string[] {
    return [...this.account, this.scope.model, branch, id];
  }
}

/** The range of the keys that start with these parts. IndexedDB sorts an array after every text. */
function within(parts: readonly string[]): IDBKeyRange {
  return IDBKeyRange.bound([...parts], [...parts, []]);
}
