import { describe, expect, it } from 'vitest';
import { accountRefusal, isShownName, memberMark, readAccount } from '../src/sources/account';

// The account's own name and settings as a source answers them (Req 4.7, PD-31).
const REVISION = 'a'.repeat(64);

describe("the account's name and settings, as a source answers them", () => {
  it('reads the names and the settings that the workspace knows, and leaves another setting out', () => {
    expect(readAccount({
      revision: REVISION, name: 'Alex Example', chosenName: 'Alex Example', providerName: 'A. Example',
      settings: { firstModel: 'shop', formats: 'en-GB', dashboard: { cards: [] } },
    })).toEqual({
      revision: REVISION, name: 'Alex Example', chosenName: 'Alex Example', providerName: 'A. Example',
      settings: { firstModel: 'shop', formats: 'en-GB' },
    });
    expect(readAccount({ revision: REVISION, settings: {} })).toEqual({ revision: REVISION, settings: {} });
  });

  it('refuses an answer that is not an account', () => {
    const valid = { revision: REVISION, settings: {} };
    for (const invalid of [
      null, 'account', {}, { ...valid, revision: 'latest' }, { revision: REVISION }, { ...valid, settings: [] },
      { ...valid, name: '' }, { ...valid, chosenName: 7 }, { ...valid, providerName: 'a'.repeat(81) },
      { ...valid, settings: { firstModel: 'a model' } }, { ...valid, settings: { firstModel: 7 } },
      { ...valid, settings: { formats: 'english' } }, { ...valid, settings: { formats: 'en-GB-u-ca-gregory' } },
    ]) expect(() => readAccount(invalid), JSON.stringify(invalid)).toThrow('invalid account settings');
  });

  it('says why a source refused: a value, an earlier revision, or no settings for this account', () => {
    expect(accountRefusal({ status: 400 })).toBe('invalid');
    expect(accountRefusal({ status: 412 })).toBe('changed');
    // An account without a membership, a key of a program, and a platform that has no such address.
    expect(accountRefusal({ status: 404 })).toBe('none');
    expect(accountRefusal({ status: 403 })).toBe('none');
    expect(accountRefusal({ status: 500 })).toBeUndefined();
    expect(accountRefusal(new Error('No answer.'))).toBeUndefined();
    expect(accountRefusal(undefined)).toBeUndefined();
  });
});

describe('a name that is shown', () => {
  it('is a text on one line that is not blank, counted in characters as the platform counts them', () => {
    expect(isShownName('Alex Example', 80)).toBe(true);
    expect(isShownName('a'.repeat(80), 80)).toBe(true);
    expect(isShownName('a'.repeat(81), 80)).toBe(false);
    // Eighty characters outside the basic plane are 160 UTF-16 units, and still eighty characters.
    expect(isShownName('𐌰'.repeat(80), 80)).toBe(true);
    expect(isShownName('𐌰'.repeat(81), 80)).toBe(false);
    for (const invalid of ['', '   ', 'Alex\nExample', 'Alex\u2028Example', 'Alex\u0007', 7, null, undefined])
      expect(isShownName(invalid, 80), JSON.stringify(invalid)).toBe(false);
  });

  it("stands in for a person without a name as the end of the platform's id, and never as a part of another id", () => {
    expect(memberMark('oidc-' + 'a'.repeat(60) + '9f3c')).toBe('9f3c');
    // A program has a name of its own, and a host's id can hold an address.
    expect(memberMark('svc-' + 'b'.repeat(64))).toBeUndefined();
    expect(memberMark('robin@example.test')).toBeUndefined();
    expect(memberMark('oidc-short')).toBeUndefined();
  });
});
