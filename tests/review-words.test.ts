import { describe, expect, it } from 'vitest';
import { authorWord, originWord, reviewLine, reviewTitle } from '../src/features/review/review-words';
import { createTranslator } from '../src/i18n';
import type { PlatformReviewSummary } from '../src/sources/model-source';

const t = createTranslator('en');
const person = 'oidc-' + 'a'.repeat(64);
const program = 'svc-' + 'b'.repeat(64);
const summary: PlatformReviewSummary = {
  id: 'review-12345678', branchId: 'main', targetVersion: 'version-1', authorId: person, origin: 'la-gram', state: 'ready',
};

describe('the words that Review and Home use for a review', () => {
  it('names each origin that the platform records, and shows another origin as the source sent it', () => {
    expect(['workspace', 'la-gram', 'merge', 'import', 'agent', 'git'].map(origin => originWord(t, origin)))
      .toEqual(['Workspace', 'la-gram', 'Merge', 'Import', 'Agent', 'git']);
  });

  it('titles a review by its message, or by its origin when it has none', () => {
    expect(reviewTitle(t, { origin: 'merge', message: 'Bring in the import branch' })).toBe('Bring in the import branch');
    expect(reviewTitle(t, { origin: 'la-gram' })).toBe('la-gram changes');
  });

  it("names the account's own review You, a program by its name, and another person only with contact details", () => {
    const signedIn = { actorId: person, name: 'alex@example.test' };
    expect(authorWord(t, summary, signedIn, false)).toBe('You');
    expect(authorWord(t, { authorId: program, authorName: 'Nightly import' }, signedIn, false)).toBe('Nightly import (program)');
    expect(authorWord(t, { authorId: program }, signedIn, false)).toBe('A program');
    expect(authorWord(t, summary, { actorId: 'oidc-' + 'c'.repeat(64) }, false)).toBeUndefined();
    expect(authorWord(t, summary, undefined, false)).toBeUndefined();
    expect(authorWord(t, summary, undefined, true)).toBe(person);
  });

  it('lists a review by its title, author, state and time, or by the end of its id when it has no time', () => {
    expect(reviewLine(t, summary, 'You', 'en')).toBe('la-gram changes · You · Ready to publish · 12345678');
    const createdAt = '2026-12-22T10:00:00Z';
    expect(reviewLine(t, { ...summary, createdAt, message: 'Rename Payments' }, undefined, 'en'))
      .toBe('Rename Payments · Ready to publish · ' + new Date(createdAt).toLocaleString('en'));
  });
});
