import type { Translate } from '../../i18n';
import type { PlatformReviewSummary, SourceIdentity } from '../../sources/model-source';

// The origins that the platform records for a change set, and `agent`, which its contract also allows (Req 9.7).
const ORIGINS = ['workspace', 'la-gram', 'merge', 'import', 'agent'] as const;
type KnownOrigin = typeof ORIGINS[number];

// A program's changes carry an author id that starts with this, a person's with `oidc-` (PD-23).
const PROGRAM_AUTHOR = 'svc-';

/** Returns the word for a change's origin. An origin that the catalogue has no word for is shown as the source sent it. */
export function originWord(t: Translate, origin: string): string {
  return (ORIGINS as readonly string[]).includes(origin) ? t(`review.originWord.${origin as KnownOrigin}`) : origin;
}

/** Returns a review's title: its message, or, when it has none, the words for changes from its origin. */
export function reviewTitle(t: Translate, review: Pick<PlatformReviewSummary, 'message' | 'origin'>): string {
  return review.message || t('review.originChanges', { origin: originWord(t, review.origin) });
}

/**
 * Returns the author of a review as Review and Home show it. The signed-in account's own review is "You", and a
 * program's is its service principal's name (PD-23). Another person is shown by id only when the host shows
 * contact details. Returns `undefined` when nothing is shown.
 */
export function authorWord(t: Translate, review: Pick<PlatformReviewSummary, 'authorId' | 'authorName'>,
  identity: SourceIdentity | undefined, showContactDetails: boolean): string | undefined {
  if (identity?.actorId !== undefined && review.authorId === identity.actorId) return t('review.authorYou');
  if (review.authorId.startsWith(PROGRAM_AUTHOR))
    return review.authorName ? t('review.authorProgram', { name: review.authorName }) : t('review.authorUnnamedProgram');
  return showContactDetails ? review.authorId : undefined;
}

/**
 * Returns the line that lists a review: its title, its author when one is shown, its state, and when it was
 * proposed. A review from a platform that sends no time ends with the last eight characters of its id instead.
 */
export function reviewLine(t: Translate, review: PlatformReviewSummary, author: string | undefined, locale: string): string {
  const date = review.createdAt ? new Date(review.createdAt).toLocaleString(locale) : review.id.slice(-8);
  return [reviewTitle(t, review), author, t(`review.platformState.${review.state}`), date]
    .filter((part): part is string => !!part).join(' · ');
}
