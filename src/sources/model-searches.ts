import { AUTHOR_NAME_LENGTH, isShownName } from './account';

/** The most characters in the name of a search that the platform keeps (PD-32). */
export const SEARCH_NAME_LENGTH = 120;
/** The most characters in the description of a search that the platform keeps (PD-32). */
export const SEARCH_DESCRIPTION_LENGTH = 500;
/** The most bytes that the definition of a search has as compact JSON in UTF-8, for the platform to keep it (PD-32). */
export const SEARCH_DEFINITION_BYTES = 16 * 1024;

/**
 * What a search looks for and how it shows the result, as the source keeps it. The source does not read into a
 * definition. `kind` names what reads it, and the other fields belong to that reader. A definition is JSON: objects,
 * lists, text, whole numbers, truth values and `null`.
 */
export interface SearchDefinition {
  readonly kind: string;
  readonly [setting: string]: unknown;
}

/** A search of the open model that the source keeps: a shared one, or one of the signed-in account's own (Req 6.7). */
export interface ModelSearch {
  /** A UUID in lower case. The address of the search has it. */
  readonly id: string;
  /**
   * 64 hexadecimal digits in lower case. The revision changes with the name, the description, the definition and
   * the sharing. A change names the revision that it was prepared against. The account's marks leave the revision
   * as it is.
   */
  readonly revision: string;
  readonly name: string;
  readonly description?: string;
  readonly definition: SearchDefinition;
  /** Every member who reads the whole model sees the search. Otherwise only its author does. */
  readonly shared: boolean;
  /** The signed-in account is the author. */
  readonly own: boolean;
  readonly authorId: string;
  /** The name of the author, as the other members see it (PD-31). Absent for an author without a name. */
  readonly authorName?: string;
  /** The signed-in account marked the search as a favourite. */
  readonly favourite: boolean;
  /** The signed-in account chose the search as the one that Inventory opens with. */
  readonly opensFirst: boolean;
  readonly createdAt: string;
  readonly changedAt: string;
}

/** What the account may do with the searches of the open model, beyond reading the shared ones (Req 6.7). */
export interface SearchAccess {
  /** Keep searches of its own, and mark searches as favourites or as the one that Inventory opens with. */
  readonly add: boolean;
  /** Share a search of its own, and change or remove it while it is shared. */
  readonly share: boolean;
  /** Change, stop sharing or remove the shared search of another account. */
  readonly manage: boolean;
}

export interface NewModelSearch {
  readonly name: string;
  readonly description?: string;
  readonly definition: SearchDefinition;
  readonly shared?: boolean;
}

/**
 * Changes to a search. A field that is left out stays as it is. `description: null` takes the description away.
 */
export interface ModelSearchChange {
  readonly name?: string;
  readonly description?: string | null;
  readonly definition?: SearchDefinition;
  readonly shared?: boolean;
}

/** A mark that an account sets on a search for itself. */
export type SearchMark = 'favourite' | 'opensFirst';

/**
 * The searches that a source keeps for the open model (Req 6.7). A search is changed in place, so that its
 * identifier, which is part of an address that people send each other, stays the same.
 *
 * A refused request rejects with an error that has the HTTP `status` of the refusal, as `searchRefusal` reads it. A
 * refusal with status 412 also has the search as it is now, as `search`.
 */
export interface ModelSearches {
  /** Lists the shared searches of the model and the account's own. */
  list(): Promise<readonly ModelSearch[]>;
  add(search: NewModelSearch): Promise<ModelSearch>;
  /**
   * Changes the search against the revision that the account saw. Returns the search as it is afterwards. Returns
   * `undefined` if the account no longer sees the search, because it stopped the sharing of another account's search.
   */
  change(id: string, revision: string, change: ModelSearchChange): Promise<ModelSearch | undefined>;
  remove(id: string, revision: string): Promise<void>;
  /** Sets or clears one of the account's marks. Choosing a search that Inventory opens with replaces the earlier one. */
  mark(id: string, mark: SearchMark, set: boolean): Promise<void>;
}

export const SEARCH_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA = /^[a-f0-9]{64}$/;

/**
 * Why the source refused a request about a search, where its answer says so.
 * - `invalid`: a name, a description or a definition that the source does not keep.
 * - `changed`: the search was changed since the account read it.
 * - `exists`: another search among the same ones already has the name.
 * - `limit`: the source keeps no more searches there.
 * - `gone`: the search was removed, or it is no longer shared with the account.
 * - `forbidden`: the account may not make this change, or not any more.
 */
export type SearchRefusal = 'invalid' | 'changed' | 'exists' | 'limit' | 'gone' | 'forbidden';
/** How a request about a search ended. `failed`: no answer from the source, or one that says nothing of the search. */
export type SearchOutcome = 'done' | 'failed' | SearchRefusal;

/** Returns why the source refused a request about a search, if its answer says so. */
export function searchRefusal(error: unknown): SearchRefusal | undefined {
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  if (status === 400) return 'invalid';
  if (status === 412) return 'changed';
  if (status === 409) return code === 'search_exists' ? 'exists' : code === 'search_limit' ? 'limit' : undefined;
  if (status === 404) return 'gone';
  if (status === 403) return 'forbidden';
}

/**
 * Returns the search as it is now, from a refusal that says the search was changed in the meantime. Returns
 * `undefined` for any other error, and for a refusal that does not carry the search.
 */
export function changedSearch(error: unknown): ModelSearch | undefined {
  const { status, search } = (error ?? {}) as { status?: unknown; search?: unknown };
  if (status !== 412 || search === undefined) return;
  try {
    return readModelSearch(search);
  } catch {
    return;
  }
}

/**
 * Checks whether the account may change, stop sharing or remove a search. An account changes its own searches. A
 * shared one needs the right to share, or for another account's search the right to manage.
 */
export function canChangeSearch(access: SearchAccess | undefined, search: Pick<ModelSearch, 'shared' | 'own'>): boolean {
  if (!access?.add) return false;
  if (!search.shared) return search.own;
  return access.manage || (search.own && access.share);
}

/**
 * Checks that a value is text to show with at most `max` characters, counted as the platform counts them. The check
 * refuses nothing else that the platform keeps, because a name that this function refused would make the whole list
 * unreadable for every member.
 */
function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value !== '' && value.length <= max * 2 && [...value].length <= max;
}

/**
 * Checks a search as a source answers it, and copies what the workspace uses. The text in it is another account's, and
 * is rendered as text. The definition is only checked to be an object with a kind, because whoever opens the search
 * reads the rest of it.
 */
export function readModelSearch(value: unknown): ModelSearch {
  const invalid = () => new Error('The platform returned an invalid search.');
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid();
  const { id, revision, name, description, definition, shared, own, authorId, authorName, favourite, opensFirst,
    createdAt, changedAt } = value as Record<string, unknown>;
  const time = (text: unknown): text is string => typeof text === 'string' && Number.isFinite(Date.parse(text));
  if (typeof id !== 'string' || !SEARCH_ID.test(id) || typeof revision !== 'string' || !SHA.test(revision)
      || !isText(name, SEARCH_NAME_LENGTH)
      || (description !== undefined && !isText(description, SEARCH_DESCRIPTION_LENGTH))
      || typeof definition !== 'object' || definition === null || Array.isArray(definition)
      || typeof (definition as { kind?: unknown }).kind !== 'string'
      || typeof shared !== 'boolean' || typeof own !== 'boolean'
      // A search that is not shared is listed for its author only.
      || (!shared && !own)
      || typeof authorId !== 'string' || !authorId
      || (authorName !== undefined && !isShownName(authorName, AUTHOR_NAME_LENGTH))
      || typeof favourite !== 'boolean' || typeof opensFirst !== 'boolean' || !time(createdAt) || !time(changedAt))
    throw invalid();
  return Object.freeze({
    id, revision, name,
    ...(description === undefined ? {} : { description }),
    definition: definition as SearchDefinition,
    shared, own, authorId,
    ...(authorName === undefined ? {} : { authorName: authorName as string }),
    favourite, opensFirst, createdAt, changedAt,
  });
}

/** Checks the list of searches as a source answers it. */
export function readModelSearchList(value: unknown): readonly ModelSearch[] {
  const { searches } = (value ?? {}) as { searches?: unknown };
  if (!Array.isArray(searches)) throw new Error('The platform returned an invalid list of searches.');
  const ids = new Set<string>();
  return searches.map(item => {
    const search = readModelSearch(item);
    if (ids.has(search.id)) throw new Error('The platform returned an invalid list of searches.');
    ids.add(search.id);
    return search;
  });
}
