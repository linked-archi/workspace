import { describe, expect, it } from 'vitest';
import {
  canChangeSearch, changedSearch, readModelSearch, readModelSearchList, searchRefusal, type SearchAccess,
} from '../src/sources/model-searches';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const search = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: ID, revision: 'a'.repeat(64), name: 'Applications without an owner', definition: { kind: 'inventory', version: 1 },
  shared: true, own: false, authorId: 'oidc-' + '1'.repeat(64), favourite: false, opensFirst: false,
  createdAt: '2027-01-02T09:00:00Z', changedAt: '2027-01-02T10:00:00Z', ...over,
});

describe('a search as a source answers it (Req 6.7)', () => {
  it('copies the fields that the workspace uses, and leaves out what the source did not send', () => {
    expect(readModelSearch(search())).toEqual(search());
    const full = search({ description: 'Checked each month.', authorName: 'Robin Example', unknown: 'left out' });
    const { unknown: _unknown, ...expected } = full;
    expect(readModelSearch(full)).toEqual(expected);
    expect(Object.isFrozen(readModelSearch(search()))).toBe(true);
  });

  it('keeps a definition of a kind that this workspace does not know, for whoever opens the search to refuse', () => {
    const definition = { kind: 'heat-map', levels: [1, 2] };
    expect(readModelSearch(search({ definition })).definition).toEqual(definition);
  });

  it('refuses a search with a field that is missing or of another type', () => {
    const invalid: Record<string, unknown>[] = [
      { id: 'one' }, { id: ID.toUpperCase() }, { revision: 'a'.repeat(63) }, { revision: 'A'.repeat(64) },
      { name: '' }, { name: 7 }, { name: 'n'.repeat(121) }, { description: '' }, { description: 'd'.repeat(501) },
      { definition: null }, { definition: [] }, { definition: {} }, { definition: { kind: 7 } }, { definition: 'inventory' },
      { shared: 'yes' }, { own: 1 }, { authorId: '' }, { authorId: undefined }, { authorName: '' }, { authorName: 'a'.repeat(121) }, { authorName: 'Two\nlines' },
      { favourite: undefined }, { opensFirst: 'no' }, { createdAt: 'yesterday' }, { changedAt: undefined },
      // A search that is not shared is listed for its author only.
      { shared: false, own: false },
    ];
    for (const over of invalid) {
      expect(() => readModelSearch(search(over)), JSON.stringify(over)).toThrow('invalid search');
    }
    for (const value of [undefined, null, 'search', [search()]]) {
      expect(() => readModelSearch(value), JSON.stringify(value)).toThrow('invalid search');
    }
  });

  it('reads every name and description that the platform keeps, so that one search cannot hide the list', () => {
    // The platform counts characters and not UTF-16 units, and takes a line separator inside a name.
    for (const name of ['𝒩'.repeat(120), 'Two\u2028lines', '\uFEFFmarked', 'ends with a mark\uFEFF']) {
      expect(readModelSearch(search({ name })).name, JSON.stringify(name)).toBe(name);
    }
    expect(readModelSearch(search({ description: '𝒟'.repeat(500) })).description).toHaveLength(1000);
    expect(() => readModelSearch(search({ name: '𝒩'.repeat(121) }))).toThrow('invalid search');
  });

  it('reads a list, and refuses one that is not a list or has a search twice', () => {
    expect(readModelSearchList({ searches: [] })).toEqual([]);
    expect(readModelSearchList({ searches: [search(), search({ id: OTHER, own: true, shared: false })] }).map(item => item.id))
      .toEqual([ID, OTHER]);
    for (const value of [undefined, null, [], {}, { searches: {} }, { searches: [search(), search()] }, { searches: [search({ name: '' })] }]) {
      expect(() => readModelSearchList(value), JSON.stringify(value)).toThrow(/invalid (list of searches|search)/);
    }
  });
});

describe('a refusal of the source (Req 6.7)', () => {
  it('reads why a request was refused from its status and code', () => {
    const refused = (status: number, code = '') => Object.assign(new Error('Refused.'), { status, code });
    expect(searchRefusal(refused(400, 'invalid_request'))).toBe('invalid');
    expect(searchRefusal(refused(412, 'search_changed'))).toBe('changed');
    expect(searchRefusal(refused(409, 'search_exists'))).toBe('exists');
    expect(searchRefusal(refused(409, 'search_limit'))).toBe('limit');
    expect(searchRefusal(refused(409, 'head_changed'))).toBeUndefined();
    expect(searchRefusal(refused(404, 'not_found'))).toBe('gone');
    expect(searchRefusal(refused(403, 'forbidden'))).toBe('forbidden');
    for (const other of [refused(500), refused(428, 'revision_required'), new Error('offline'), undefined, null, 'refused']) {
      expect(searchRefusal(other)).toBeUndefined();
    }
  });

  it('takes the search as it is now from a refusal that says the search was changed, and from no other', () => {
    const latest = search({ revision: 'b'.repeat(64), name: 'Applications that nobody owns' });
    const refused = (status: number, carried: unknown) => Object.assign(new Error('Refused.'), { status, search: carried });
    expect(changedSearch(refused(412, latest))).toEqual(latest);
    expect(changedSearch(refused(409, latest))).toBeUndefined();
    expect(changedSearch(refused(412, undefined))).toBeUndefined();
    // A search that cannot be read is not shown: the list is read again instead.
    expect(changedSearch(refused(412, { ...latest, name: '' }))).toBeUndefined();
    expect(changedSearch(undefined)).toBeUndefined();
  });
});

describe('what an account may change (Req 6.7)', () => {
  const access = (over: Partial<SearchAccess> = {}): SearchAccess => ({ add: true, share: false, manage: false, ...over });
  const own = { shared: false, own: true }, ownShared = { shared: true, own: true }, others = { shared: true, own: false };

  it('lets every account change its own searches that are not shared', () => {
    expect(canChangeSearch(access(), own)).toBe(true);
    expect(canChangeSearch(access({ add: false, share: true, manage: true }), own)).toBe(false);
    expect(canChangeSearch(undefined, own)).toBe(false);
    // No role changes the search that another account keeps to itself.
    expect(canChangeSearch(access({ share: true, manage: true }), { shared: false, own: false })).toBe(false);
  });

  it('asks for the right to share before an account changes a search that it shared', () => {
    // An account whose role was lowered to a viewer no longer changes what it shared. A curator can.
    expect(canChangeSearch(access(), ownShared)).toBe(false);
    expect(canChangeSearch(access({ share: true }), ownShared)).toBe(true);
    expect(canChangeSearch(access({ manage: true }), ownShared)).toBe(true);
  });

  it('asks for the right to manage before an account changes the shared search of another', () => {
    expect(canChangeSearch(access({ share: true }), others)).toBe(false);
    expect(canChangeSearch(access({ share: true, manage: true }), others)).toBe(true);
  });
});
