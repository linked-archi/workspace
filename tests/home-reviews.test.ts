import { describe, expect, it } from 'vitest';
import { homeReviews, type HomeReviews } from '../src/features/home/home-reviews';
import type { PlatformReviewSummary } from '../src/sources/model-source';

const me = 'oidc-' + 'a'.repeat(64);
const other = 'oidc-' + 'c'.repeat(64);
const program = 'svc-' + 'b'.repeat(64);
const review = (id: string, authorId: string, state: PlatformReviewSummary['state']): PlatformReviewSummary =>
  ({ id, branchId: 'main', targetVersion: 'version-1', authorId, origin: 'workspace', state });
// In the platform's order: open reviews first, each part newest first.
const reviews = [
  review('mine-open', me, 'ready'), review('program-open', program, 'ready'), review('other-blocked', other, 'blocked'),
  review('mine-published', me, 'published'), review('other-stale', other, 'stale'), review('other-published', other, 'published'),
];
const ids = (groups: HomeReviews) => ({
  waiting: groups.waiting.map(item => item.id), mine: groups.mine.map(item => item.id), published: groups.published.map(item => item.id),
});

describe("Home's groups of the open branch's reviews", () => {
  it("sorts the reviews into those waiting for review, the account's own and the published, in the list's order", () => {
    expect(ids(homeReviews(reviews, me, true))).toEqual({
      waiting: ['program-open', 'other-blocked'],
      mine: ['mine-open', 'mine-published'],
      published: ['mine-published', 'other-published'],
    });
  });

  it("has nothing waiting for an account that may not publish, and no own reviews without the account's id", () => {
    expect(homeReviews(reviews, me, false).waiting).toEqual([]);
    expect(ids(homeReviews(reviews, undefined, true))).toEqual({
      waiting: ['mine-open', 'program-open', 'other-blocked'], mine: [], published: ['mine-published', 'other-published'],
    });
  });

  it('lists at most the limit in each group', () => {
    expect(ids(homeReviews(reviews, me, true, 1))).toEqual({ waiting: ['program-open'], mine: ['mine-open'], published: ['mine-published'] });
  });
});
