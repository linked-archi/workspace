import type { PlatformReviewSummary } from '../../sources/model-source';

/** Number of reviews that each of Home's groups lists. Review lists all of them. */
export const HOME_REVIEW_LIMIT = 5;

/** The open branch's reviews in Home's groups (Req 5.2). */
export interface HomeReviews {
  /** Open reviews that someone else proposed. Empty for an account that may not publish. */
  readonly waiting: readonly PlatformReviewSummary[];
  /** The signed-in account's own reviews, in every state. */
  readonly mine: readonly PlatformReviewSummary[];
  /** The latest published reviews. */
  readonly published: readonly PlatformReviewSummary[];
}

/**
 * Sorts a branch's reviews into Home's groups, at most `limit` in each. Each group keeps the list's order: the
 * platform lists open reviews first, each part newest first. Without the account's id, no review counts as the
 * account's own, so `mine` is empty and every open review is someone else's.
 */
export function homeReviews(reviews: readonly PlatformReviewSummary[], actorId: string | undefined,
  mayPublish: boolean, limit = HOME_REVIEW_LIMIT): HomeReviews {
  const own = (review: PlatformReviewSummary) => actorId !== undefined && review.authorId === actorId;
  const open = (review: PlatformReviewSummary) => review.state !== 'published' && review.state !== 'stale';
  return {
    waiting: mayPublish ? reviews.filter(review => open(review) && !own(review)).slice(0, limit) : [],
    mine: reviews.filter(own).slice(0, limit),
    published: reviews.filter(review => review.state === 'published').slice(0, limit),
  };
}
