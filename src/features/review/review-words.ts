import type { Translate } from '../../i18n';
import { memberMark } from '../../sources/account';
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
 * Returns the author of a review as Review, Home and History show it (Req 9.7):
 * - the signed-in account's own review is "You";
 * - a program's is the name of its service principal (PD-23);
 * - another person's is that person's name (PD-31);
 * - a person without a name is "Member" with the last four characters of the account's id.
 *
 * A person's name with an `@` in it, and an id that is not one of the platform's, can hold an address. Each is shown
 * only when the host shows contact details. Returns `undefined` when nothing is shown.
 */
export function authorWord(t: Translate, review: Pick<PlatformReviewSummary, 'authorId' | 'authorName'>,
  identity: SourceIdentity | undefined, showContactDetails: boolean): string | undefined {
  if (identity?.actorId !== undefined && review.authorId === identity.actorId) return t('review.authorYou');
  if (review.authorId.startsWith(PROGRAM_AUTHOR))
    return review.authorName ? t('review.authorProgram', { name: review.authorName }) : t('review.authorUnnamedProgram');
  // The platform sends no name with an `@`, also not one that only looks like it, such as the full-width sign.
  if (review.authorName && (showContactDetails || !review.authorName.normalize('NFKC').includes('@'))) return review.authorName;
  const mark = memberMark(review.authorId);
  if (mark) return t('review.authorMember', { mark });
  return showContactDetails ? review.authorId : undefined;
}

/**
 * Returns the line that lists a review: its title, its author when one is shown, its state, and when it was
 * proposed. A review from a platform that sends no time ends with the last eight characters of its id instead.
 * `formats` is the language tag whose way of writing dates is used, and `undefined` is the browser's own.
 */
export function reviewLine(t: Translate, review: PlatformReviewSummary, author: string | undefined, formats: string | undefined): string {
  const date = review.createdAt ? new Date(review.createdAt).toLocaleString(formats) : review.id.slice(-8);
  return [reviewTitle(t, review), author, t(`review.platformState.${review.state}`), date]
    .filter((part): part is string => !!part).join(' · ');
}
